package com.turbosave.videodownloader

import java.io.BufferedInputStream
import java.io.Closeable
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

/** A terminating chunk is emitted only after a clean upstream EOF. */
internal fun writeRelayBody(input: InputStream, output: OutputStream, prefix: ByteArray, chunked: Boolean, checkActive: () -> Unit = {}) {
    fun write(bytes: ByteArray, count: Int) {
        if (count == 0) return
        if (chunked) output.write((count.toString(16) + "\r\n").toByteArray(Charsets.US_ASCII))
        output.write(bytes, 0, count)
        if (chunked) output.write("\r\n".toByteArray())
    }
    checkActive()
    write(prefix, prefix.size)
    val buffer = ByteArray(64 * 1024)
    while (true) {
        checkActive()
        val n = input.read(buffer)
        if (n < 0) break
        write(buffer, n)
    }
    if (chunked) output.write("0\r\n\r\n".toByteArray())
    output.flush()
}

internal class PublicHttpResponse(
    val status: Int,
    val headers: Map<String, String>,
    val body: InputStream,
    private val release: () -> Unit = {},
) : Closeable {
    override fun close() { try { body.close() } finally { release() } }
}

/** The caller owns this response until the complete body has been consumed. */
internal fun readPublicHttpResponse(input: InputStream, budget: NetworkBudget): PublicHttpResponse {
    val stream = BufferedInputStream(input)
    var headerBytes = 0
    fun line(countHeaders: Boolean = true): String {
        val result = StringBuilder()
        while (true) {
            budget.check()
            val byte = stream.read()
            require(byte >= 0) { "Incomplete response headers." }
            if (countHeaders) require(++headerBytes <= 65536) { "Response headers are too large." }
            require(result.length < 8192) { "Response line is too large." }
            if (byte == 10) return result.toString().removeSuffix("\r")
            require(byte == 13 || byte in 32..126) { "Invalid response header." }
            result.append(byte.toChar())
        }
    }
    var status: Int
    var informational = 0
    val headers = mutableMapOf<String, String>()
    while (true) {
        val first = line().split(' ')
        require(first.size >= 2 && first[0] in setOf("HTTP/1.0", "HTTP/1.1")) { "Invalid response." }
        status = first[1].toInt()
        require(status in 100..599) { "Unsupported response status." }
        headers.clear()
        while (true) {
            val text = line()
            if (text.isEmpty()) break
            val name = text.substringBefore(':').lowercase()
            require(':' in text && name.matches(Regex("[a-z0-9!#$%&'*+.^_`|~-]+"))) { "Invalid response header." }
            require(name !in headers || name !in setOf("content-length", "content-range", "transfer-encoding", "location")) { "Ambiguous response headers." }
            headers[name] = text.substringAfter(':').trim()
        }
        if (status == 101 || status !in 100..199) break
        require(++informational <= 16) { "Too many informational responses." }
    }
    val transfer = headers["transfer-encoding"]?.lowercase()
    require(transfer == null || "content-length" !in headers) { "Ambiguous response framing." }
    require(transfer == null || transfer == "chunked") { "Unsupported response encoding." }
    val length = headers["content-length"]?.let {
        require(it.matches(Regex("[0-9]+"))) { "Invalid content length." }
        it.toLong().also { n -> require(n >= 0) }
    }
    var remaining = length
    var chunk = 0L
    var delimiter = false
    var ended = status !in setOf(200, 206)
    val body = object : InputStream() {
        override fun read(): Int {
            val one = ByteArray(1)
            return if (read(one, 0, 1) < 0) -1 else one[0].toInt() and 255
        }
        override fun read(bytes: ByteArray, offset: Int, count: Int): Int {
            if (count == 0) return 0
            budget.check()
            if (ended || remaining == 0L) return -1
            if (transfer == "chunked" && chunk == 0L) {
                if (delimiter) require(line(false).isEmpty()) { "Invalid chunk delimiter." }
                val text = line(false).substringBefore(';')
                require(text.matches(Regex("[a-fA-F0-9]{1,15}"))) { "Invalid response chunk." }
                chunk = text.toLong(16)
                if (chunk == 0L) { ended = true; return -1 }
                delimiter = true
            }
            val limit = minOf(count.toLong(), remaining ?: Long.MAX_VALUE, if (transfer == "chunked") chunk else Long.MAX_VALUE).toInt()
            val n = stream.read(bytes, offset, limit)
            budget.check()
            if (n < 0) {
                require(transfer != "chunked" && remaining == null) { "Incomplete response body." }
                ended = true
                return -1
            }
            remaining = remaining?.minus(n)
            if (transfer == "chunked") chunk -= n
            return n
        }
        override fun close() = stream.close()
    }
    return PublicHttpResponse(status, headers.toMap(), body)
}

internal fun openPublicHttp(
    uri: URI, rules: LinkRules, headers: Map<String, String>, budget: NetworkBudget,
): PublicHttpResponse {
    val host = uri.host.trimEnd('.')
    var last: Exception? = null
    for (address in rules.publicAddresses(host, budget).sortedBy { it.address.size }.take(4)) {
        val raw = Socket()
        val alarm = budget.closeAtDeadline(raw)
        try {
            raw.connect(InetSocketAddress(address, 443), minOf(8000, budget.remainingMillis().toInt()))
            raw.soTimeout = minOf(20000, budget.remainingMillis().toInt())
            val tls = (SSLSocketFactory.getDefault() as SSLSocketFactory).createSocket(raw, host, 443, true) as SSLSocket
            tls.soTimeout = raw.soTimeout
            tls.sslParameters = tls.sslParameters.apply { endpointIdentificationAlgorithm = "HTTPS" }
            tls.startHandshake()
            val path = uri.rawPath.takeUnless { it.isNullOrEmpty() } ?: "/"
            val target = path + (uri.rawQuery?.let { "?$it" } ?: "")
            require(target.none { it <= ' ' || it == '\u007f' }) { "Invalid request path." }
            val request = buildString {
                append("GET $target HTTP/1.1\r\nHost: $host\r\nConnection: close\r\nAccept-Encoding: identity\r\n")
                if (headers.keys.none { it.equals("user-agent", true) }) append("User-Agent: TurboSave-Android/1.5\r\n")
                headers.forEach { (name, value) ->
                    require(name.matches(Regex("[a-zA-Z0-9-]+")) && value.length <= 8192 && value.none { it == '\r' || it == '\n' || it == '\u0000' }) { "Invalid request headers." }
                    require(name.lowercase() !in setOf("host", "connection", "accept-encoding")) { "Reserved request header." }
                    append("$name: $value\r\n")
                }
                append("\r\n")
            }
            tls.outputStream.write(request.toByteArray(Charsets.UTF_8))
            tls.outputStream.flush()
            val response = readPublicHttpResponse(tls.inputStream, budget)
            return PublicHttpResponse(response.status, response.headers, response.body) { alarm.close(); raw.close() }
        } catch (error: Exception) {
            alarm.close()
            raw.close()
            last = error
        }
        budget.check()
    }
    throw last ?: IllegalStateException("No public connection was available.")
}

internal fun publicRedirectHeaders(from: URI, to: URI, headers: Map<String, String>): Map<String, String> {
    fun port(uri: URI) = if (uri.port == -1) 443 else uri.port
    if (from.scheme.equals(to.scheme, true) && from.host.equals(to.host, true) && port(from) == port(to)) return headers
    return headers.filterKeys { it.lowercase() !in setOf("cookie", "authorization", "referer") }
}

internal fun followPublicHttp(
    value: String, rules: LinkRules, headers: Map<String, String>, budget: NetworkBudget,
    open: (URI, LinkRules, Map<String, String>, NetworkBudget) -> PublicHttpResponse = ::openPublicHttp,
): PublicHttpResponse {
    var uri = rules.validate(value, budget)
    var forwarded = headers
    repeat(5) {
        val response = open(uri, rules, forwarded, budget)
        if (response.status !in setOf(301, 302, 303, 307, 308)) return response
        val location = response.headers["location"]
        response.close()
        val next = rules.validate(uri.resolve(location ?: error("Invalid redirect.")).toString(), budget)
        forwarded = publicRedirectHeaders(uri, next, forwarded)
        uri = next
    }
    error("Too many redirects.")
}
