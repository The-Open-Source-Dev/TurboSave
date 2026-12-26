package com.turbosave.videodownloader

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class ClipPreparationTest {
    @Test fun aSlowAccurateClipGetsIndependentSourceEncoderAndTransferDeadlines() {
        var elapsed = 0L
        val clock = { elapsed * 1_000_000 }
        val source = ClipPhase.SOURCE.budget(clock)
        elapsed = 60_000
        source.check()
        val encode = ClipPhase.ENCODE.budget(clock)
        elapsed = 360_000
        encode.check()
        assertThrows(IllegalStateException::class.java) { source.check() }
        val transfer = ClipPhase.TRANSFER.budget(clock)
        elapsed = 540_000
        assertThrows(IllegalStateException::class.java) { encode.check() }
        assertTrue(transfer.remainingMillis() > 0)
    }

    @Test fun sampleCapacityUsesBothTrackHintsWithSensibleBounds() {
        assertEquals(700_000, clipBufferCapacity(700_000, 8_000))
        assertEquals(64 * 1024, clipBufferCapacity(10, 10))
        assertEquals(1024 * 1024, clipBufferCapacity(700_000, null))
        assertEquals(16 * 1024 * 1024, clipBufferCapacity(Int.MAX_VALUE, 5))
        assertEquals(16 * 1024 * 1024, clipBufferCapacity(null, 5))
    }

    @Test fun accurateVerificationHandlesAbsentDimensions() {
        assertEquals(1080 to 1920, requireClipDimensions(1080, 1920))
        assertThrows(IllegalArgumentException::class.java) { requireClipDimensions(null, 1920) }
        assertThrows(IllegalArgumentException::class.java) { requireClipDimensions(1080, null) }
        assertThrows(IllegalArgumentException::class.java) { requireClipDimensions(1080, 0) }
    }
}
