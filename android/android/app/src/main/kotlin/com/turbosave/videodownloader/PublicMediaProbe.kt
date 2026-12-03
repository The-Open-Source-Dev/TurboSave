package com.turbosave.videodownloader

import java.io.InputStream
import java.net.URI

internal data class ProbeResponse(val status: Int, val headers: Map<String, String>, val prefix: ByteArray)

internal fun readProbeResponse(input: InputStream, budget: NetworkBudget = NetworkBudget()): ProbeResponse {
    val response = readPublicHttpResponse(input, budget)
    return ProbeResponse(response.status, response.headers, response.body.readPrefix(512))
}

internal fun InputStream.readPrefix(limit: Int): ByteArray {
    val bytes = ByteArray(limit)
    var count = 0
    while (count < limit) {
        val n = read(bytes, count, limit - count)
        if (n < 0) break
        if (n > 0) count += n
    }
    return bytes.copyOf(count)
}

/** Probe and complete transfers use the same checked, pinned TLS connection. */
internal fun publicMediaProbe(uri: URI, rules: LinkRules, headers: Map<String, String>, budget: NetworkBudget = NetworkBudget()): ProbeResponse =
    openPublicHttp(uri, rules, headers + ("Range" to "bytes=0-511"), budget).use {
        ProbeResponse(it.status, it.headers, it.body.readPrefix(512))
    }
