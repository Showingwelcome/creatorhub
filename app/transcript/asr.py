"""第 2 层：OpenAI 兼容 `/audio/transcriptions` 语音转写与多模态视觉/音频直出客户端。

安全边界：
- 默认 trust_env=False（按配置支持 direct / system / custom 代理），不跟随重定向；
- 支持 API Key 留空连接本地 faster-whisper-server / whisper.cpp 等自建服务；
- 自动协商 verbose_json -> json -> text 响应格式，并自动累加分片时间戳偏移；
- 所有异常信息经过脱敏处理，绝不回显 API Key 或敏感上游报文。
"""
from __future__ import annotations

import asyncio
import base64
import io
import json
import threading
import time
from typing import Any, Callable
from urllib.parse import urlsplit
import wave

import httpx

from app.agent.config import inference_url
from app.agent.privacy import redact
from app.agent.streaming import NativeStream, SSEDecoder, StreamError
from app.ai_copywriting import PLATFORM_LABELS

from .config import (
    detect_system_proxy_url,
    is_fake_ip_target,
    make_llm_connection,
    resolve_httpx_proxy_kwargs,
)
from .media_prep import AudioChunk, expand_coarse_segments, split_text_into_timed_segments


class TranscriptAsrError(RuntimeError):
    """脱敏后的语音转写或视觉提取异常。"""


def build_asr_transcription_url(base_url: str, api_path_mode: str = "auto") -> str:
    base = (base_url or "").strip().rstrip("/")
    if not base:
        raise TranscriptAsrError("Please configure the speech transcription API endpoint in \"Settings → Copy Extraction\" first")
    if base.endswith("/audio/transcriptions"):
        return base
    if api_path_mode == "auto" and not urlsplit(base).path:
        base += "/v1"
    return base + "/audio/transcriptions"


def _http_client_kwargs(
    *,
    timeout: float,
    proxy_mode: str = "direct",
    proxy_url: str = "",
    target_url: str = "",
    connect_timeout: float = 15.0,
) -> dict[str, Any]:
    read_t = max(10.0, min(600.0, float(timeout or 120.0)))
    kwargs: dict[str, Any] = {
        "timeout": httpx.Timeout(timeout=read_t, connect=min(read_t, connect_timeout)),
        "follow_redirects": False,
        **resolve_httpx_proxy_kwargs(proxy_mode=proxy_mode, proxy_url=proxy_url, target_url=target_url),
    }
    return kwargs


def _format_timeout_hint(proxy_mode: str, target_url: str, label: str = "Speech-to-text endpoint") -> str:
    if (proxy_mode or "direct") == "direct":
        sys_p = detect_system_proxy_url()
        if sys_p or is_fake_ip_target(target_url):
            p_txt = f"（检测到系统代理 {sys_p}）" if sys_p else ""
            return f"连接{label}直连超时{p_txt}：本机开启了代理/Fake-IP 网络接管，请将「网络访问方式」切换为「跟随本机系统代理」后保存重试"
    return f"连接{label}超时，请检查接口地址与网络代理设置"


def _asr_http_error(status: int, secrets: tuple[str, ...], detail_hint: str = "") -> TranscriptAsrError:
    clean_hint = redact(detail_hint[:160], secrets).strip() if detail_hint else ""
    suffix = f"（{clean_hint}）" if clean_hint else ""
    if status == 401:
        return TranscriptAsrError(f"Speech transcription authentication failed (HTTP 401), please check whether the ASR API Key is valid {suffix}")
    if status == 402:
        return TranscriptAsrError(f"Insufficient speech transcription account quota (HTTP 402){suffix}")
    if status == 403:
        return TranscriptAsrError(f"Speech transcription request rejected (HTTP 403), please check model permissions or provider policy {suffix}")
    if status in {404, 405}:
        return TranscriptAsrError(
            f"Speech transcription endpoint does not exist (HTTP {status}), please check whether the endpoint supports /v1/audio/transcriptions {suffix}"
        )
    if status == 413:
        return TranscriptAsrError("Single audio segment exceeds the upstream size limit (HTTP 413)")
    if status == 429:
        return TranscriptAsrError(f"Speech transcription rate limit or quota limit triggered (HTTP 429), please try again later {suffix}")
    return TranscriptAsrError(f"Speech-to-text service returned HTTP {status}{suffix}")


def _parse_asr_payload(
    raw_bytes: bytes,
    content_type: str,
    *,
    offset: float,
    fallback_duration: float,
) -> tuple[str, list[dict[str, Any]], str]:
    """解析 verbose_json / json / 纯文本响应，并叠加分片时间偏移量。"""
    ctype = (content_type or "").lower()
    if "text/html" in ctype:
        raise TranscriptAsrError("The speech-to-text endpoint returned an HTML page; please check the endpoint base URL and the /v1 path")

    text_body = raw_bytes.decode("utf-8", errors="replace").strip()
    data: Any = None
    if text_body.startswith("{"):
        try:
            data = json.loads(text_body)
        except ValueError:
            data = None

    if isinstance(data, dict):
        if data.get("error"):
            err = data["error"]
            msg = err.get("message") if isinstance(err, dict) else str(err)
            raise TranscriptAsrError(f"Speech-to-text upstream returned an error: {str(msg or '')[:160]}")
        full_text = str(data.get("text") or "").strip()
        lang = str(data.get("language") or "").strip()
        raw_segs = data.get("segments")
        segments: list[dict[str, Any]] = []
        if isinstance(raw_segs, list):
            for seg in raw_segs:
                if not isinstance(seg, dict):
                    continue
                s_txt = str(seg.get("text") or "").strip()
                if not s_txt:
                    continue
                try:
                    st = max(0.0, float(seg.get("start") or 0.0)) + offset
                    ed = max(st, float(seg.get("end") or st + 1.5)) + offset
                except (TypeError, ValueError):
                    st = offset
                    ed = offset + max(1.0, fallback_duration)
                segments.append({"start": round(st, 2), "end": round(ed, 2), "text": s_txt})
        if not full_text and segments:
            full_text = "\n".join(s["text"] for s in segments)
        if full_text and not segments:
            segments = split_text_into_timed_segments(
                full_text,
                offset=offset,
                duration=max(1.0, fallback_duration),
            )
        elif segments:
            segments = expand_coarse_segments(segments, total_duration=offset + max(1.0, fallback_duration))
        return full_text, segments, lang

    # 纯文本响应
    if text_body:
        segments = split_text_into_timed_segments(
            text_body,
            offset=offset,
            duration=max(1.0, fallback_duration),
        )
        return text_body, segments, ""
    return "", [], ""


async def _transcribe_single_chunk(
    client: httpx.AsyncClient,
    url: str,
    chunk: AudioChunk,
    asr_cfg: dict[str, Any],
    *,
    preferred_formats: list[str],
    cancel_event: threading.Event | None = None,
) -> tuple[str, list[dict[str, Any]], str, str]:
    if cancel_event and cancel_event.is_set():
        raise TranscriptAsrError("Task canceled")

    api_key = str(asr_cfg.get("api_key") or "").strip()
    secrets = (api_key,) if api_key else ()
    model = str(asr_cfg.get("model") or "").strip()
    if not model:
        raise TranscriptAsrError("Please enter the speech-to-text model name (e.g., FunAudioLLM/SenseVoiceSmall or whisper-1)")

    headers: dict[str, str] = {}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    audio_bytes = await asyncio.to_thread(chunk.path.read_bytes)
    mime = "audio/wav" if chunk.path.suffix.lower() == ".wav" else "audio/mpeg"
    language = str(asr_cfg.get("language") or "").strip()
    prompt = str(asr_cfg.get("prompt") or "").strip()

    last_err: TranscriptAsrError | None = None
    for fmt in preferred_formats:
        form_data: dict[str, str] = {"model": model, "response_format": fmt}
        if language and language != "auto":
            form_data["language"] = language
        if prompt:
            form_data["prompt"] = prompt[:400]

        try:
            resp = await client.post(
                url,
                headers=headers,
                data=form_data,
                files={"file": (chunk.path.name, audio_bytes, mime)},
            )
        except httpx.TimeoutException as exc:
            raise TranscriptAsrError(_format_timeout_hint(str(asr_cfg.get("proxy_mode") or "direct"), url, "Speech-to-text endpoint")) from exc
        except httpx.HTTPError as exc:
            if str(asr_cfg.get("proxy_mode") or "direct") == "direct" and (detect_system_proxy_url() or is_fake_ip_target(url)):
                raise TranscriptAsrError(_format_timeout_hint("direct", url, "Speech-to-text endpoint")) from exc
            raise TranscriptAsrError(f"Unable to connect to speech transcription service: {exc.__class__.__name__}") from exc

        if resp.status_code == 200:
            text, segs, lang = _parse_asr_payload(
                resp.content,
                resp.headers.get("content-type", ""),
                offset=chunk.offset,
                fallback_duration=chunk.duration,
            )
            return text, segs, lang, fmt

        # 部分服务（如 SenseVoice / gpt-4o-mini-transcribe）不支持 verbose_json，自动降级为 json / text
        err_msg = ""
        try:
            err_json = resp.json()
            if isinstance(err_json, dict) and err_json.get("error"):
                e_obj = err_json["error"]
                err_msg = str(e_obj.get("message") if isinstance(e_obj, dict) else e_obj)
            elif isinstance(err_json, dict) and err_json.get("detail"):
                err_msg = str(err_json["detail"])
        except Exception:
            err_msg = ""

        if resp.status_code in {400, 422} and fmt != preferred_formats[-1]:
            last_err = _asr_http_error(resp.status_code, secrets, err_msg)
            continue

        raise _asr_http_error(resp.status_code, secrets, err_msg)

    raise last_err or TranscriptAsrError("Speech transcription call failed")


async def transcribe_audio_chunks(
    chunks: list[AudioChunk],
    asr_cfg: dict[str, Any],
    *,
    on_chunk_progress: Callable[[int, int], None] | None = None,
    cancel_event: threading.Event | None = None,
) -> dict[str, Any]:
    """并发调用标准 `/audio/transcriptions` 转写全部分片并按时间偏移合并。"""
    if not chunks:
        return {"text": "", "segments": [], "language": "", "usage": {}}

    url = build_asr_transcription_url(
        str(asr_cfg.get("base_url") or ""),
        str(asr_cfg.get("api_path_mode") or "auto"),
    )
    concurrency = max(1, min(4, int(asr_cfg.get("concurrency") or 2)))
    sem = asyncio.Semaphore(concurrency)
    total = len(chunks)
    done_count = 0
    results: list[tuple[int, str, list[dict[str, Any]], str]] = []
    # 记录已探测成功的格式，避免多切片重复触发 400 降级
    negotiated_fmt: list[str] = ["verbose_json", "json", "text"]

    client_kwargs = _http_client_kwargs(
        timeout=float(asr_cfg.get("timeout") or 120.0),
        proxy_mode=str(asr_cfg.get("proxy_mode") or "direct"),
        proxy_url=str(asr_cfg.get("proxy_url") or ""),
        target_url=url,
    )

    async with httpx.AsyncClient(**client_kwargs) as client:
        async def _worker(idx: int, ch: AudioChunk) -> None:
            nonlocal done_count
            async with sem:
                if cancel_event and cancel_event.is_set():
                    raise TranscriptAsrError("Task canceled")
                fmts = list(negotiated_fmt)
                txt, segs, lang, used_fmt = await _transcribe_single_chunk(
                    client,
                    url,
                    ch,
                    asr_cfg,
                    preferred_formats=fmts,
                    cancel_event=cancel_event,
                )
                if used_fmt != negotiated_fmt[0] and used_fmt in negotiated_fmt:
                    negotiated_fmt[:] = negotiated_fmt[negotiated_fmt.index(used_fmt) :]
                results.append((idx, txt, segs, lang))
                done_count += 1
                if on_chunk_progress:
                    try:
                        on_chunk_progress(done_count, total)
                    except Exception:
                        pass

        await asyncio.gather(*(_worker(i, c) for i, c in enumerate(chunks)))

    results.sort(key=lambda item: item[0])
    merged_segments: list[dict[str, Any]] = []
    text_parts: list[str] = []
    detected_lang = ""
    for _, txt, segs, lang in results:
        if lang and not detected_lang:
            detected_lang = lang
        if txt.strip():
            text_parts.append(txt.strip())
        merged_segments.extend(segs)

    raw_text = "\n".join(text_parts).strip()
    return {
        "text": raw_text,
        "segments": merged_segments,
        "language": detected_lang,
        "chunks": total,
    }


# ─────────────────── 多模态视觉 (OCR/图文) 与原生音频提取 ───────────────────

def _extract_multimodal_response_text(provider: str, payload: Any) -> tuple[str, dict[str, int]]:
    if not isinstance(payload, dict):
        raise TranscriptAsrError("Multimodal model returned an invalid structure (not a JSON object)")
    if payload.get("error") or payload.get("type") == "error":
        err = payload.get("error")
        msg = err.get("message") if isinstance(err, dict) else str(err or "")
        raise TranscriptAsrError(f"Multimodal model returned an error: {str(msg)[:160]}")

    usage_raw = payload.get("usage") if isinstance(payload.get("usage"), dict) else {}
    in_tok = int(usage_raw.get("prompt_tokens") or usage_raw.get("input_tokens") or 0)
    out_tok = int(usage_raw.get("completion_tokens") or usage_raw.get("output_tokens") or 0)
    usage = {"input_tokens": in_tok, "output_tokens": out_tok}

    if provider == "anthropic":
        blocks = payload.get("content")
        if not isinstance(blocks, list):
            raise TranscriptAsrError("Anthropic vision response is missing the content array")
        text = "".join(str(b.get("text") or "") for b in blocks if isinstance(b, dict) and b.get("type") == "text")
        return text.strip(), usage

    if provider == "openai_responses":
        output = payload.get("output")
        if not isinstance(output, list):
            raise TranscriptAsrError("Responses vision response missing output array")
        parts: list[str] = []
        for item in output:
            if isinstance(item, dict) and item.get("type") == "message":
                for p in item.get("content") or []:
                    if isinstance(p, dict) and p.get("type") in {"output_text", "text"}:
                        parts.append(str(p.get("text") or ""))
        return "\n".join(parts).strip(), usage

    choices = payload.get("choices")
    if not isinstance(choices, list) or not choices:
        raise TranscriptAsrError("Multimodal response is missing the choices array")
    msg = choices[0].get("message") if isinstance(choices[0], dict) else {}
    content = msg.get("content") if isinstance(msg, dict) else ""
    if isinstance(content, list):
        content = "\n".join(str(b.get("text") or "") for b in content if isinstance(b, dict) and b.get("type") == "text")
    return str(content or "").strip(), usage


async def _post_multimodal_llm(
    route: dict[str, Any],
    *,
    system_prompt: str,
    user_content_blocks: list[dict[str, Any]],
) -> tuple[str, dict[str, int]]:
    provider = str(route.get("provider") or "openai_compatible")
    api_key = str(route.get("api_key") or "").strip()
    secrets = (api_key,) if api_key else ()
    model = str(route.get("model") or "").strip()
    max_tokens = int(route.get("max_output_tokens") or 2048)
    output_param = str(route.get("output_token_parameter") or "max_tokens")

    conn = make_llm_connection(route)
    url = inference_url(conn)

    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
    if api_key:
        if provider == "anthropic":
            headers["x-api-key"] = api_key
        else:
            headers["Authorization"] = f"Bearer {api_key}"

    body: dict[str, Any] = {"model": model, "stream": False}
    if provider == "anthropic":
        headers["anthropic-version"] = "2023-06-01"
        body["system"] = system_prompt
        body["messages"] = [{"role": "user", "content": user_content_blocks}]
        body["max_tokens"] = max_tokens
    elif provider == "openai_responses":
        body["instructions"] = system_prompt
        body["input"] = [{"role": "user", "content": user_content_blocks}]
        body["max_output_tokens"] = max_tokens
        body["store"] = False
    else:
        body["messages"] = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content_blocks},
        ]
        body[output_param] = max_tokens

    p_mode = str(route.get("proxy_mode") or "direct")
    client_kwargs = _http_client_kwargs(
        timeout=max(150.0, float(route.get("timeout") or 150.0)),
        proxy_mode=p_mode,
        proxy_url=str(route.get("proxy_url") or ""),
        target_url=url,
    )
    try:
        async with httpx.AsyncClient(**client_kwargs) as client:
            resp = await client.post(url, headers=headers, json=body)
            if resp.status_code == 400:
                retry_body = dict(body)
                changed = False
                err_txt = resp.text[:400].lower()
                if provider == "openai_compatible" and "max_tokens" in retry_body and (
                    "max_completion_tokens" in err_txt or "max_tokens" in err_txt
                ):
                    retry_body["max_completion_tokens"] = retry_body.pop("max_tokens")
                    changed = True
                if provider == "openai_responses" and ("stream" in err_txt or retry_body.get("stream") is False):
                    retry_body["stream"] = True
                    changed = True
                if changed:
                    resp = await client.post(url, headers=headers, json=retry_body)
    except httpx.TimeoutException as exc:
        raise TranscriptAsrError(_format_timeout_hint(p_mode, url, "Multimodal vision model")) from exc
    except httpx.HTTPError as exc:
        if p_mode == "direct" and (detect_system_proxy_url() or is_fake_ip_target(url)):
            raise TranscriptAsrError(_format_timeout_hint("direct", url, "Multimodal vision model")) from exc
        raise TranscriptAsrError(f"Failed to connect to the multimodal model: {exc.__class__.__name__}") from exc

    if resp.status_code != 200:
        raise TranscriptAsrError(
            redact(f"多模态模型返回 HTTP {resp.status_code}（模型 {model} 可能不支持图片/音频输入）", secrets)
        )

    ctype = (resp.headers.get("content-type") or "").lower()
    if "text/event-stream" in ctype:
        try:
            decoder, stream = SSEDecoder(), NativeStream(provider)
            for name, data in decoder.feed(resp.content):
                stream.feed(name, data)
                if stream.done:
                    break
            payload = stream.payload()
        except StreamError as exc:
            raise TranscriptAsrError(redact(f"解析多模态流响应失败：{exc}", secrets)) from exc
    else:
        try:
            payload = resp.json()
        except ValueError as exc:
            raise TranscriptAsrError("Multimodal model returned a non-JSON response. Please check the API endpoint and protocol") from exc

    text, usage = _extract_multimodal_response_text(provider, payload)
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL | re.IGNORECASE).strip()
    return redact(text, secrets) if api_key else text, usage


import re  # noqa: E402


async def extract_visual_text_vlm(
    data_uris: list[str],
    *,
    platform: str,
    title: str,
    media_type: str,
    route: dict[str, Any],
) -> tuple[str, dict[str, int]]:
    """调用视觉多模态模型提取图集图片或无声/花字视频关键帧中的文字与核心画面信息。"""
    if not data_uris:
        return "", {"input_tokens": 0, "output_tokens": 0}

    provider = str(route.get("provider") or "openai_compatible")
    pf_label = PLATFORM_LABELS.get(platform, platform or "Social media")
    kind_desc = "Multi-image image-text note" if media_type == "images" else "Keyframes extracted from the video"

    system_prompt = (
        "你是专业的社交媒体图文与视频画面文字提取助手。"
        "请准确识别并提取每张画面中的所有可见文字（大字标题、花字字幕、PPT/终端文字、列表要点、关键数据），"
        "并用简洁的一句话补充画面内容。输出要求：使用干净整洁的纯文本分段（如「【画面 1】…」），"
        "不要使用 ### 或 ** 等 Markdown 符号，不要编造画面中不存在的文字。"
    )
    intro_text = (
        f"来源平台：{pf_label}\n"
        f"载体类型：{kind_desc}（共 {len(data_uris)} 张图）\n"
        f"原作品描述参考（仅供辅助纠错，请以画面实际内容为准）：\n<caption_ref>\n{(title or '')[:600]}\n</caption_ref>\n\n"
        "请按顺序输出每张图/关键帧中的完整画面文字与要点："
    )

    blocks: list[dict[str, Any]] = []
    if provider == "anthropic":
        blocks.append({"type": "text", "text": intro_text})
        for uri in data_uris:
            header, _, b64_data = uri.partition(",")
            media_mime = "image/jpeg"
            if "image/png" in header:
                media_mime = "image/png"
            elif "image/webp" in header:
                media_mime = "image/webp"
            blocks.append({
                "type": "image",
                "source": {"type": "base64", "media_type": media_mime, "data": b64_data},
            })
    elif provider == "openai_responses":
        blocks.append({"type": "input_text", "text": intro_text})
        for uri in data_uris:
            blocks.append({"type": "input_image", "image_url": uri})
    else:
        blocks.append({"type": "text", "text": intro_text})
        for uri in data_uris:
            blocks.append({"type": "image_url", "image_url": {"url": uri}})

    return await _post_multimodal_llm(route, system_prompt=system_prompt, user_content_blocks=blocks)


async def transcribe_audio_multimodal(
    chunks: list[AudioChunk],
    *,
    title: str,
    route: dict[str, Any],
    on_chunk_progress: Callable[[int, int], None] | None = None,
    cancel_event: threading.Event | None = None,
) -> dict[str, Any]:
    """针对支持原生音频输入的多模态兼容模型（如 Gemini / Qwen-Omni / GPT-4o-audio），直接传音频出逐字稿。"""
    if not chunks:
        return {"text": "", "segments": [], "language": "", "usage": {}}
    if str(route.get("provider") or "openai_compatible") != "openai_compatible":
        raise TranscriptAsrError("Multimodal audio direct output mode requires a channel compatible with the OpenAI Chat Completions protocol (e.g., Gemini / Qwen-Omni)")

    system_prompt = (
        "You are a high-accuracy verbatim speech transcription assistant. Transcribe the input audio word-for-word into accurate text with normal punctuation; do not summarize, omit, or add explanations."
    )
    merged_texts: list[str] = []
    segments: list[dict[str, Any]] = []
    total_in = 0
    total_out = 0
    total = len(chunks)

    for idx, ch in enumerate(chunks):
        if cancel_event and cancel_event.is_set():
            raise TranscriptAsrError("Task canceled")
        audio_bytes = await asyncio.to_thread(ch.path.read_bytes)
        b64_audio = base64.b64encode(audio_bytes).decode("ascii")
        user_blocks = [
            {
                "type": "text",
                "text": (
                    f"请逐字转写这段音频（作品标题参考：{(title or '')[:200]}）。"
                    "若音频中无任何人声，请仅回复「[无人声]」。"
                ),
            },
            {
                "type": "input_audio",
                "input_audio": {"data": b64_audio, "format": "mp3"},
            },
        ]
        txt, usage = await _post_multimodal_llm(
            route, system_prompt=system_prompt, user_content_blocks=user_blocks
        )
        total_in += usage.get("input_tokens", 0)
        total_out += usage.get("output_tokens", 0)
        clean_txt = "" if txt.strip() == "[No voice]" else txt.strip()
        if clean_txt:
            merged_texts.append(clean_txt)
            segments.extend(
                split_text_into_timed_segments(
                    clean_txt,
                    offset=ch.offset,
                    duration=max(1.0, ch.duration),
                )
            )
        if on_chunk_progress:
            try:
                on_chunk_progress(idx + 1, total)
            except Exception:
                pass

    return {
        "text": "\n".join(merged_texts).strip(),
        "segments": segments,
        "language": "",
        "usage": {"input_tokens": total_in, "output_tokens": total_out},
    }


# ─────────────────── ASR 接口连通性极速探测 ───────────────────

def _make_silent_wav_bytes(duration_sec: float = 0.6, sample_rate: int = 16000) -> bytes:
    frames = int(duration_sec * sample_rate)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(b"\x00\x00" * frames)
    return buf.getvalue()


async def test_asr_connection(asr_cfg: dict[str, Any]) -> dict[str, Any]:
    """用内存合成的 0.6 秒轻量静音 WAV 实测 `/audio/transcriptions` 连通性、鉴权与模型名。"""
    mode = str(asr_cfg.get("mode") or "openai_whisper")
    if mode == "subtitle_only":
        return {"ok": True, "elapsed_ms": 0, "detail": "Currently in 'native subtitles/on-screen text only' mode; no external ASR service needed"}
    if mode == "multimodal_audio":
        return {"ok": True, "elapsed_ms": 0, "detail": "Currently in 'multimodal audio direct' mode; small audio files will be processed via the AI parsing channel below"}

    url = build_asr_transcription_url(
        str(asr_cfg.get("base_url") or ""),
        str(asr_cfg.get("api_path_mode") or "auto"),
    )
    model = str(asr_cfg.get("model") or "").strip()
    if not model:
        raise TranscriptAsrError("Please fill in the ASR speech model name first")

    api_key = str(asr_cfg.get("api_key") or "").strip()
    secrets = (api_key,) if api_key else ()
    headers: dict[str, str] = {}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    wav_bytes = _make_silent_wav_bytes()
    p_mode = str(asr_cfg.get("proxy_mode") or "direct")
    client_kwargs = _http_client_kwargs(
        timeout=min(30.0, float(asr_cfg.get("timeout") or 30.0)),
        proxy_mode=p_mode,
        proxy_url=str(asr_cfg.get("proxy_url") or ""),
        target_url=url,
        connect_timeout=8.0,
    )

    t0 = time.monotonic()
    last_err: Exception | None = None
    async with httpx.AsyncClient(**client_kwargs) as client:
        for fmt in ("verbose_json", "json", "text"):
            try:
                resp = await client.post(
                    url,
                    headers=headers,
                    data={"model": model, "response_format": fmt},
                    files={"file": ("probe.wav", wav_bytes, "audio/wav")},
                )
            except httpx.TimeoutException as exc:
                raise TranscriptAsrError(_format_timeout_hint(p_mode, url, "Speech-to-text endpoint")) from exc
            except httpx.HTTPError as exc:
                if p_mode == "direct" and (detect_system_proxy_url() or is_fake_ip_target(url)):
                    raise TranscriptAsrError(_format_timeout_hint(p_mode, url, "Speech-to-text endpoint")) from exc
                raise TranscriptAsrError(f"Unable to connect to speech transcription service: {exc.__class__.__name__}") from exc

            if resp.status_code == 200:
                elapsed_ms = int((time.monotonic() - t0) * 1000)
                host = urlsplit(url).hostname or ""
                return {
                    "ok": True,
                    "elapsed_ms": elapsed_ms,
                    "model": model,
                    "host": host,
                    "response_format": fmt,
                    "detail": f"ASR API connectivity OK ({host} · {model} · Format {fmt} · {elapsed_ms}ms）",
                }
            if resp.status_code in {400, 422} and fmt != "text":
                last_err = _asr_http_error(resp.status_code, secrets)
                continue
            err_hint = ""
            try:
                ej = resp.json()
                if isinstance(ej, dict):
                    e_obj = ej.get("error") or ej.get("detail") or ""
                    err_hint = str(e_obj.get("message") if isinstance(e_obj, dict) else e_obj)
            except Exception:
                err_hint = ""
            raise _asr_http_error(resp.status_code, secrets, err_hint)

    raise last_err or TranscriptAsrError("Speech-to-text endpoint test failed")
