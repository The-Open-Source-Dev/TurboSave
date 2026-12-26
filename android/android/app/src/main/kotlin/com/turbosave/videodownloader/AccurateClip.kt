package com.turbosave.videodownloader

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import android.os.Handler
import android.os.HandlerThread
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import java.io.File
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import kotlin.math.abs

@OptIn(UnstableApi::class)
internal fun writeAccurateClip(
    context: Context, input: File, output: File, localStartMs: Long, durationMs: Long,
    checkActive: () -> Unit,
) {
    val thread = HandlerThread("TurboSave clip encoder").apply { start() }
    val handler = Handler(thread.looper)
    val result = CompletableFuture<ExportResult>()
    var transformer: Transformer? = null
    try {
        handler.post {
            try {
                val item = MediaItem.Builder().setUri(Uri.fromFile(input))
                    .setClippingConfiguration(MediaItem.ClippingConfiguration.Builder()
                        .setStartPositionMs(localStartMs)
                        .setEndPositionMs(localStartMs + durationMs)
                        .build())
                    .build()
                val encoder = Transformer.Builder(context)
                    .setLooper(thread.looper)
                    .setVideoMimeType(MimeTypes.VIDEO_H264)
                    .setAudioMimeType(MimeTypes.AUDIO_AAC)
                    .setEncoderFactory(DefaultEncoderFactory.Builder(context).setEnableFallback(false).build())
                    .addListener(object : Transformer.Listener {
                        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                            result.complete(exportResult)
                        }
                        override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                            result.completeExceptionally(exportException)
                        }
                    }).build()
                transformer = encoder
                encoder.start(EditedMediaItem.Builder(item).build(), output.absolutePath)
            } catch (error: Exception) {
                result.completeExceptionally(error)
            }
        }
        var report: ExportResult? = null
        while (report == null) {
            checkActive()
            try { report = result.get(250, TimeUnit.MILLISECONDS) }
            catch (_: TimeoutException) { /* Keep checking for cancellation and the job deadline. */ }
            catch (_: java.util.concurrent.ExecutionException) { error("This device could not encode the selected quality.") }
        }
        require(abs(report.durationMs - durationMs) <= 250 && output.length() in 1..96_000_000) {
            "Accurate Trim could not verify the requested duration."
        }
        require(clipTrackDimensions(input) == clipTrackDimensions(output)) {
            "The device could not keep the selected video dimensions."
        }
    } finally {
        handler.post {
            try { if (!result.isDone) transformer?.cancel() }
            finally { thread.quitSafely() }
        }
        try { thread.join(2_000) } catch (_: InterruptedException) { Thread.currentThread().interrupt() }
    }
}

internal fun requireClipDimensions(width: Int?, height: Int?): Pair<Int, Int> {
    require(width != null && height != null && width > 0 && height > 0) { "The clip has no valid video dimensions." }
    return width to height
}

private fun clipTrackDimensions(file: File): Pair<Int, Int> {
    val extractor = MediaExtractor()
    try {
        extractor.setDataSource(file.absolutePath)
        val tracks = (0 until extractor.trackCount).map(extractor::getTrackFormat)
        require(tracks.any { it.getString(MediaFormat.KEY_MIME) == "audio/mp4a-latm" }) { "Clip audio is missing." }
        val video = tracks.firstOrNull { it.getString(MediaFormat.KEY_MIME) == "video/avc" }
            ?: error("Clip video is missing.")
        val width = if (video.containsKey(MediaFormat.KEY_WIDTH)) video.getInteger(MediaFormat.KEY_WIDTH) else null
        val height = if (video.containsKey(MediaFormat.KEY_HEIGHT)) video.getInteger(MediaFormat.KEY_HEIGHT) else null
        return requireClipDimensions(width, height)
    } finally {
        extractor.release()
    }
}
