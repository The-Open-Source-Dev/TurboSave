package com.turbosave.videodownloader

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.net.InetAddress
import org.junit.Assert.*
import org.junit.Test

class PublicHttpStreamTest {
    private val rules = LinkRules(false, emptySet()) { arrayOf(InetAddress.getByAddress(byteArrayOf(8, 8, 8, 8))) }

    @Test fun relayEmitsTheFinalChunkOnlyForCompleteTransfers() {
        val output = ByteArrayOutputStream()
        writeRelayBody(ByteArrayInputStream("body".toByteArray()), output, "head".toByteArray(), true)
        assertEquals("4\r\nhead\r\n4\r\nbody\r\n0\r\n\r\n", output.toString("US-ASCII"))
        output.reset()
        val upstream = readPublicHttpResponse(ByteArrayInputStream(
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n4\r\nfLaC\r\n8\r\nshort".toByteArray()), NetworkBudget())
        try {
            writeRelayBody(upstream.body, output, byteArrayOf(), true)
            fail("Incomplete transfer was accepted")
        } catch (_: IllegalArgumentException) { }
        assertFalse(output.toString("US-ASCII").endsWith("0\r\n\r\n"))
    }

    @Test fun completeTransferRetainsBytesBeyondThePreflightPrefix() {
        val media = ByteArray(128 * 1024) { (it % 251).toByte() }
        val head = "HTTP/1.1 200 OK\r\nContent-Length: ${media.size}\r\nContent-Type: video/mp4\r\n\r\n".toByteArray()
        val response = readPublicHttpResponse(ByteArrayInputStream(head + media), NetworkBudget())
        val prefix = response.body.readPrefix(512)
        assertArrayEquals(media, prefix + response.body.readBytes())
    }

    @Test fun completeChunkedBodyIsDecodedWithoutChunkMarkers() {
        val bytes = "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n4\r\nfLaC\r\n5;ext=yes\r\n12345\r\n0\r\n\r\n"
        val response = readPublicHttpResponse(ByteArrayInputStream(bytes.toByteArray()), NetworkBudget())
        assertEquals("fLaC12345", response.body.readBytes().toString(Charsets.US_ASCII))
    }

    @Test fun truncatedContentLengthAndChunksFailInsteadOfPublishingShortFiles() {
        for (head in listOf("Content-Length: 20\r\n\r\nshort", "Transfer-Encoding: chunked\r\n\r\n14\r\nshort")) {
            try {
                readPublicHttpResponse(ByteArrayInputStream(("HTTP/1.1 200 OK\r\n" + head).toByteArray()), NetworkBudget()).body.readBytes()
                fail("Incomplete body was accepted")
            } catch (_: IllegalArgumentException) { }
        }
    }

    @Test fun ambiguousAndNegativeLengthsFail() {
        for (head in listOf("Content-Length: -1", "Content-Length: 2\r\nTransfer-Encoding: chunked", "Content-Length: 2\r\nContent-Length: 3")) {
            try {
                readPublicHttpResponse(ByteArrayInputStream(("HTTP/1.1 200 OK\r\n$head\r\n\r\n").toByteArray()), NetworkBudget())
                fail("Ambiguous framing was accepted")
            } catch (_: IllegalArgumentException) { }
        }
    }

    @Test fun redirectsAreRevalidatedBeforeTheNextConnection() {
        var connections = 0
        try {
            followPublicHttp("https://example.com/media", rules, emptyMap(), NetworkBudget()) { _, _, _, _ ->
                connections++
                PublicHttpResponse(302, mapOf("location" to "https://127.0.0.1/private"), ByteArrayInputStream(byteArrayOf()))
            }
            fail("Private redirect was accepted")
        } catch (_: IllegalArgumentException) { }
        assertEquals(1, connections)
    }

    @Test fun redirectDropsCredentialsAndReferrerWhenOriginChanges() {
        var closed = false
        var connections = 0
        val response = followPublicHttp("https://example.com/media", rules,
            mapOf("cookie" to "private", "referer" to "private-page", "Range" to "bytes=512-"), NetworkBudget()) { uri, _, headers, _ ->
            connections++
            if (connections == 1) PublicHttpResponse(302, mapOf("location" to "https://cdn.example.com/media"), ByteArrayInputStream(byteArrayOf())) { closed = true }
            else {
                assertTrue(closed)
                assertEquals("cdn.example.com", uri.host)
                assertFalse(headers.containsKey("cookie"))
                assertFalse(headers.containsKey("referer"))
                assertEquals("bytes=512-", headers["Range"])
                PublicHttpResponse(206, emptyMap(), ByteArrayInputStream("audio".toByteArray()))
            }
        }
        assertEquals("audio", response.body.readBytes().toString(Charsets.US_ASCII))
    }

    @Test fun transferDnsIsCheckedAgainBeforeConnecting() {
        var lookups = 0
        val changing = LinkRules(false, emptySet()) {
            arrayOf(InetAddress.getByAddress(if (++lookups == 1) byteArrayOf(8, 8, 8, 8) else byteArrayOf(127, 0, 0, 1)))
        }
        try {
            followPublicHttp("https://example.com/media", changing, emptyMap(), NetworkBudget())
            fail("Rebound DNS was accepted")
        } catch (_: IllegalArgumentException) { }
        assertEquals(2, lookups)
    }
}
