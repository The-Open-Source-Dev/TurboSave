package com.turbosave.videodownloader

import android.media.MediaCodec
import android.media.MediaDataSource
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import java.io.File
import java.nio.ByteBuffer

private const val CLIP_BLOCK_BYTES = 256 * 1024

internal data class VideoClip(val startMs: Long, val endMs: Long, val mode: String = "fast") {
    init {
        require(startMs in 0..86_400_000 && endMs in 100..86_400_000 &&
            endMs - startMs in 100..120_000) { "Choose a clip between 0.1 seconds and two minutes." }
        require(mode in setOf("fast", "accurate")) { "Choose Fast Trim or Accurate Trim." }
    }
}

internal data class ClipByteRange(val start: Long, val end: Long, val total: Long) {
    companion object {
        fun parse(value: String?, requested: Long, requestedEnd: Long): ClipByteRange {
            val match = Regex("bytes (\\d{1,12})-(\\d{1,12})/(\\d{1,12})").matchEntire(value.orEmpty())
                ?: error("This video does not support partial reads.")
            val (start, end, total) = match.destructured.toList().map(String::toLong)
            require(start == requested && end == minOf(requestedEnd, total - 1) && end >= start && total > 0) {
                "The source returned a different byte range."
            }
            return ClipByteRange(start, end, total)
        }
    }
}

private class ClipSource(
    private val url: String,
    private val rules: LinkRules,
    private val headers: Map<String, String>,
    private val budget: NetworkBudget,
    private val checkActive: () -> Unit,
) : MediaDataSource() {
    private val blocks = object : LinkedHashMap<Long, ByteArray>(8, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<Long, ByteArray>?) = size > 8
    }
    private var total = -1L
    private var fetched = 0L
    private var etag: String? = null

    private fun block(position: Long): ByteArray = blocks.getOrPut(position) {
        checkActive()
        val end = position + CLIP_BLOCK_BYTES - 1
        val requestHeaders = headers.filterKeys { it.lowercase() !in setOf("range", "if-match", "if-range") }.toMutableMap()
        requestHeaders["Range"] = "bytes=$position-$end"
        etag?.let { requestHeaders["If-Match"] = it }
        followPublicHttp(url, rules, requestHeaders, budget).use { response ->
            require(response.status == 206 && response.headers["content-encoding"].let { it == null || it == "identity" }) {
                "The source does not provide read ranges for clipping."
            }
            val range = ClipByteRange.parse(response.headers["content-range"], position, end)
            require(total == -1L || total == range.total) { "The source changed during clipping." }
            val responseTag = response.headers["etag"]?.takeIf { it.startsWith('"') }
            require(etag == null || etag == responseTag) { "The source changed during clipping." }
            if (total < 0) etag = responseTag
            total = range.total
            val length = (range.end - range.start + 1).toInt()
            require(fetched + length <= 96_000_000) { "The selected range needs too much input data." }
            val bytes = response.body.readPrefix(length)
            require(bytes.size == length) { "The clip source ended early." }
            fetched += bytes.size
            bytes
        }
    }

    @Synchronized override fun getSize(): Long {
        if (total < 0) block(0)
        return total
    }

    @Synchronized override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
        budget.check()
        if (size == 0) return 0
        val length = getSize()
        if (position < 0 || position >= length) return -1
        var copied = 0
        while (copied < size && position + copied < length) {
            val cursor = position + copied
            val start = cursor / CLIP_BLOCK_BYTES * CLIP_BLOCK_BYTES
            val data = block(start)
            val index = (cursor - start).toInt()
            val count = minOf(size - copied, data.size - index)
            check(count > 0) { "The source returned an incomplete block." }
            data.copyInto(buffer, offset + copied, index, index + count)
            copied += count
        }
        return copied
    }

    @Synchronized override fun close() { blocks.clear() }
}

internal fun clipBufferCapacity(videoMax: Int?, audioMax: Int?): Int =
    maxOf(videoMax?.takeIf { it > 0 } ?: 16 * 1024 * 1024, audioMax?.takeIf { it > 0 } ?: 1024 * 1024)
        .coerceIn(64 * 1024, 16 * 1024 * 1024)

internal enum class ClipPhase(private val timeoutMillis: Long) {
    SOURCE(5 * 60_000L), ENCODE(8 * 60_000L), TRANSFER(5 * 60_000L);

    fun budget(clock: () -> Long = System::nanoTime) = NetworkBudget(timeoutMillis, clock)
}

internal fun writeVideoClip(
    output: File, url: String, rules: LinkRules, headers: Map<String, String>, clip: VideoClip,
    budget: NetworkBudget, checkActive: () -> Unit,
): Long {
    val extractor = MediaExtractor()
    val media = ClipSource(url, rules, headers, budget, checkActive)
    try {
        extractor.setDataSource(media)
        val tracks = (0 until extractor.trackCount).associateWith(extractor::getTrackFormat)
        val video = tracks.entries.firstOrNull { it.value.getString(MediaFormat.KEY_MIME) == "video/avc" }
            ?: error("Clipping requires an H.264 MP4 track.")
        val audio = tracks.entries.firstOrNull { it.value.getString(MediaFormat.KEY_MIME) == "audio/mp4a-latm" }
            ?: error("Clipping requires an AAC audio track.")
        val videoDuration = if (video.value.containsKey(MediaFormat.KEY_DURATION))
            video.value.getLong(MediaFormat.KEY_DURATION) else error("The source has no video duration.")
        val end = clip.endMs * 1000
        require(end <= videoDuration + 50_000) { "The clip exceeds the video duration." }
        extractor.selectTrack(video.key)
        extractor.seekTo(clip.startMs * 1000, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
        val actualStart = extractor.sampleTime
        require(actualStart >= 0 && actualStart < end && clip.startMs * 1000 - actualStart <= 2_000_000) {
            "The nearest keyframe is too far from the selected start."
        }
        extractor.selectTrack(audio.key)
        extractor.seekTo(actualStart, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
        val muxer = MediaMuxer(output.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        try {
            val outputTracks = mapOf(video.key to muxer.addTrack(video.value), audio.key to muxer.addTrack(audio.value))
            muxer.start()
            fun maxInputSize(format: MediaFormat): Int? =
                if (format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE) else null
            val buffer = ByteBuffer.allocateDirect(clipBufferCapacity(maxInputSize(video.value), maxInputSize(audio.value)))
            val info = MediaCodec.BufferInfo()
            val written = mutableSetOf<Int>()
            val ended = mutableSetOf<Int>()
            var bytes = 0L
            while (ended.size < outputTracks.size) {
                budget.check()
                checkActive()
                val track = extractor.sampleTrackIndex
                if (track < 0) break
                val time = extractor.sampleTime
                if (time >= end) ended.add(track)
                if (track !in ended && time >= actualStart) {
                    buffer.clear()
                    val count = extractor.readSampleData(buffer, 0)
                    require(count in 1..buffer.capacity()) { "Unsupported media sample." }
                    require(extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_ENCRYPTED == 0) { "Protected media is unsupported." }
                    bytes += count
                    require(bytes <= 96_000_000) { "The clip is too large for this source." }
                    val sync = extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0
                    if (track != video.key || track in written || sync) {
                        buffer.position(0)
                        buffer.limit(count)
                        info.set(0, count, time - actualStart, if (sync) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0)
                        muxer.writeSampleData(outputTracks.getValue(track), buffer, info)
                        written.add(track)
                    }
                }
                if (!extractor.advance()) break
            }
            require(written.size == 2) { "The clip did not contain both tracks." }
            muxer.stop()
        } finally {
            muxer.release()
        }
        checkActive()
        val check = MediaExtractor()
        try {
            check.setDataSource(output.absolutePath)
            require(check.trackCount == 2 && output.length() > 0) { "Clip verification failed." }
        } finally { check.release() }
        return actualStart
    } finally {
        extractor.release()
        media.close()
    }
}
