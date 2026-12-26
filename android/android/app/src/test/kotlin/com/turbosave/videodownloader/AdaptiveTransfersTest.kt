package com.turbosave.videodownloader

import android.app.DownloadManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class AdaptiveTransfersTest {
    @Test fun reorderedBFrameTimestampsArePreservedInDecodeOrder() {
        val decodeOrder = listOf(0L, 120000L, 40000L, 80000L, 160000L)
        assertEquals(decodeOrder, decodeOrder.map(::samplePresentationTime))
        assertThrows(IllegalStateException::class.java) { samplePresentationTime(-1L) }
    }

    @Test fun directCancelUsesCurrentSystemStatusAndPreservesAnAlreadyCompletedFile() {
        var status = DownloadManager.STATUS_RUNNING
        var removed = 0
        val cancel = { removeUnfinishedDownload(status = { status }, remove = { removed++ }) }
        status = DownloadManager.STATUS_SUCCESSFUL
        cancel()
        assertEquals(0, removed)
        status = DownloadManager.STATUS_PAUSED
        cancel()
        assertEquals(1, removed)
        removeUnfinishedDownload(status = { null }, remove = { removed++ })
        assertEquals(1, removed)
    }

    @Test fun combinesBytesAndWaitsForBothParts() {
        val video = PartState(DownloadManager.STATUS_SUCCESSFUL, 100, 100)
        val audio = PartState(DownloadManager.STATUS_RUNNING, 20, 50)
        val progress = combinedParts(video, audio)
        assertEquals("downloading", progress["status"])
        assertEquals(120L, progress["bytes"])
        assertEquals(150L, progress["total"])
        assertEquals("merging", combinedParts(video, audio.copy(status = DownloadManager.STATUS_SUCCESSFUL))["status"])
    }

    @Test fun failureAndUnknownSizeAreReported() {
        val video = PartState(DownloadManager.STATUS_RUNNING, 10, -1)
        val audio = PartState(DownloadManager.STATUS_FAILED, 0, -1, 403)
        val result = combinedParts(video, audio)
        assertEquals("failed", result["status"])
        assertEquals(-1L, result["total"])
        assertEquals(true, (result["error"] as String).contains("403"))
        assertEquals("failed", combinedParts(video, null)["status"])
    }

    @Test fun completedWithUnknownTotalUsesTheTransferredBytes() {
        val part = PartState(DownloadManager.STATUS_SUCCESSFUL, 153, -1)
        assertEquals(153L, completedPartBytes(part))
        assertEquals(0L, completedPartBytes(part.copy(bytes = -1)))
        assertEquals(190L, completedPartBytes(part.copy(bytes = -1, total = 190)))
    }
}
