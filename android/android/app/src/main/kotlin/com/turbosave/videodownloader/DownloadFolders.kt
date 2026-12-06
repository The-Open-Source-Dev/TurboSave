package com.turbosave.videodownloader

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import org.json.JSONObject

internal class DownloadFolders(context: Context) {
    private val prefs = context.getSharedPreferences("download_folders_v1", Context.MODE_PRIVATE)
    private val resolver = context.contentResolver

    fun selected(): Uri? = prefs.getString("folder", null)?.let(Uri::parse)
    fun label(): String = prefs.getString("label", null) ?: defaultLabel

    fun choose(folder: Uri, flags: Int): String {
        require(folder.scheme == "content" && DocumentsContract.isTreeUri(folder)) { "Choose a folder in Android Files." }
        val permissions = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        require(flags and permissions == permissions) { "Choose a folder TurboSave can read and write." }
        resolver.takePersistableUriPermission(folder, permissions)
        val document = DocumentsContract.buildDocumentUriUsingTree(folder, DocumentsContract.getTreeDocumentId(folder))
        val columns = arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_FLAGS)
        val name = resolver.query(document, columns, null, null, null)?.use { cursor ->
            require(cursor.moveToFirst() && cursor.getInt(1) and DocumentsContract.Document.FLAG_DIR_SUPPORTS_CREATE != 0) {
                "Android cannot save files in this folder. Choose another folder."
            }
            cursor.getString(0)
        } ?: error("Android cannot access that folder.")
        check(prefs.edit().putString("folder", folder.toString()).putString("label", name).commit()) {
            "Could not save the folder choice."
        }
        return name
    }

    fun reset(): String {
        check(prefs.edit().remove("folder").remove("label").commit()) { "Could not reset the download folder." }
        return defaultLabel
    }

    fun assign(id: Long, folder: Uri, name: String, mime: String) {
        require(resolver.persistedUriPermissions.any { it.uri == folder && it.isReadPermission && it.isWritePermission }) {
            "The download folder is unavailable. Choose it again in Settings."
        }
        save(id, JSONObject().put("tree", folder.toString()).put("name", name).put("mime", mime))
    }

    fun pendingIds(): List<Long> = prefs.all.keys.mapNotNull { key ->
        val id = key.toLongOrNull() ?: return@mapNotNull null
        val record = read(id) ?: return@mapNotNull null
        id.takeIf { !record.has("final") && !record.has("error") }
    }
    fun finalUri(id: Long): String? = read(id)?.optString("final")?.takeIf { it.isNotEmpty() }
    fun completed(id: Long): Map<String, Any?>? {
        val record = read(id) ?: return null
        val uri = record.optString("final").takeIf { it.isNotEmpty() } ?: return null
        val bytes = record.optLong("bytes")
        return mapOf("id" to id, "status" to "completed", "uri" to uri, "bytes" to bytes, "total" to bytes)
    }

    fun finish(id: Long, downloads: DownloadManager, adaptive: AdaptiveTransfers): Map<String, Any?>? = synchronized(exportLock) {
        val record = read(id) ?: return@synchronized null
        completed(id)?.let { return@synchronized it }
        record.optString("error").takeIf { it.isNotEmpty() }?.let {
            return@synchronized mapOf("id" to id, "status" to "failed", "error" to it)
        }
        val merged = adaptive.get(id) != null
        val source = if (merged) adaptive.finalUri(id)?.let(Uri::parse)
            else downloads.getUriForDownloadedFile(id)
        if (source == null) return@synchronized null
        try {
            resolver.openInputStream(source)?.use { input ->
                require(hasMediaSignature(readMediaPrefix(input))) { "Downloaded file is not supported media." }
            } ?: error("Could not read the downloaded file.")
            clearPartial(record)
            val tree = Uri.parse(record.getString("tree"))
            val folder = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
            val output = DocumentsContract.createDocument(
                resolver, folder, record.getString("mime"), record.getString("name")
            ) ?: error("Android could not create a file in the selected folder.")
            record.put("partial", output.toString())
            save(id, record)
            val bytes = resolver.openInputStream(source)?.use { input ->
                resolver.openOutputStream(output)?.use { input.copyTo(it) }
            } ?: error("Could not write the downloaded file.")
            check(bytes > 0) { "The downloaded file was empty." }
            record.remove("partial")
            record.put("final", output.toString()).put("bytes", bytes)
            save(id, record)
            // Only remove the app-owned staging file after the new location is committed.
            runCatching {
                if (merged) resolver.delete(source, null, null) else downloads.remove(id)
            }
            completed(id)
        } catch (_: Exception) {
            val message = "Could not save to the selected folder. Choose a writable folder in Settings and retry."
            read(id)?.let {
                runCatching { clearPartial(it) }
                save(id, it.put("error", message))
            }
            mapOf("id" to id, "status" to "failed",
                "error" to message)
        }
    }

    fun discard(id: Long) = synchronized(exportLock) {
        val record = read(id) ?: return@synchronized
        runCatching { clearPartial(record) }
        prefs.edit().remove(id.toString()).commit()
    }

    private fun read(id: Long): JSONObject? = prefs.getString(id.toString(), null)?.let(::JSONObject)
    private fun save(id: Long, record: JSONObject) {
        check(prefs.edit().putString(id.toString(), record.toString()).commit()) { "Could not save transfer destination." }
    }
    private fun clearPartial(record: JSONObject) {
        record.optString("partial").takeIf { it.isNotEmpty() }?.let {
            check(DocumentsContract.deleteDocument(resolver, Uri.parse(it))) { "Could not remove an incomplete file." }
            record.remove("partial")
        }
    }

    companion object {
        const val defaultLabel = "Downloads/TurboSave"
        private val exportLock = Any()
    }
}
