package com.turbosave.videodownloader

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class VideoClipTest {
    @Test fun clipBoundariesAreValidated() {
        assertEquals(0L, VideoClip(0, 120_000).startMs)
        assertThrows(IllegalArgumentException::class.java) { VideoClip(-1, 2000) }
        assertThrows(IllegalArgumentException::class.java) { VideoClip(0, 120_001) }
        assertThrows(IllegalArgumentException::class.java) { VideoClip(3000, 2000) }
    }

    @Test fun responseMustMatchTheActualRequestedRange() {
        assertEquals(100L, ClipByteRange.parse("bytes 32-99/100", 32, 200).total)
        assertThrows(IllegalArgumentException::class.java) { ClipByteRange.parse("bytes 0-99/100", 32, 200) }
        assertThrows(IllegalArgumentException::class.java) { ClipByteRange.parse("bytes 32-98/100", 32, 200) }
        assertThrows(IllegalStateException::class.java) { ClipByteRange.parse(null, 0, 10) }
    }
}
