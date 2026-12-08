package com.squadup.app

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URLEncoder
import java.net.URL
import java.util.concurrent.TimeUnit

data class SquadEvent(
    val id: String,
    val title: String,
    val description: String,
    val sport: String,
    val emoji: String,
    val format: String,
    val teamCount: Int,
    val skill: String,
    val startsAt: String,
    val venue: String,
    val address: String,
    val capacity: Int,
    val joined: Int,
    val teamCapacity: Int,
    val feePaise: Int,
    val courtFeePaise: Int,
    val equipmentFeePaise: Int,
    val hostName: String,
    val hostVerified: Boolean,
    val status: String,
    val rules: List<String>,
    val teams: List<SquadTeam>,
    val roster: List<SquadPlayer>,
    val lightTeam: List<String>,
    val darkTeam: List<String>,
) {
    companion object {
        fun fromJson(json: JSONObject): SquadEvent {
            val teamsJson = json.optJSONArray("teams") ?: JSONArray()
            val rosterJson = json.optJSONArray("roster") ?: JSONArray()
            val rulesJson = json.optJSONArray("rules") ?: JSONArray()
            val assignments = json.optJSONArray("assignments") ?: JSONArray()
            val lightNames = mutableListOf<String>()
            val darkNames = mutableListOf<String>()
            for (index in 0 until assignments.length()) {
                val item = assignments.optJSONObject(index) ?: continue
                if (item.optString("team") == "light") lightNames.add(item.optString("name"))
                else if (item.optString("team") == "dark") darkNames.add(item.optString("name"))
            }
            val parsedTeams = (0 until teamsJson.length()).mapNotNull { index ->
                teamsJson.optJSONObject(index)?.let {
                    SquadTeam(
                        id = it.optString("id"),
                        name = it.optString("name"),
                        number = it.optInt("number"),
                        capacity = it.optInt("capacity"),
                        joined = it.optInt("joined"),
                        status = it.optString("status"),
                    )
                }
            }
            val parsedRoster = (0 until rosterJson.length()).mapNotNull { index ->
                rosterJson.optJSONObject(index)?.let {
                    SquadPlayer(it.optString("user_id"), it.optString("name"), it.optInt("players", 1))
                }
            }
            val parsedRules = (0 until rulesJson.length()).mapNotNull { index ->
                rulesJson.optJSONObject(index)?.optString("rule_text")
                    ?: rulesJson.optString(index).takeIf(String::isNotBlank)
            }
            val venueName = json.optString("venue_name")
                .ifBlank { json.optString("venueName") }
                .ifBlank { "Local court" }
            return SquadEvent(
                id = json.optString("id"),
                title = json.optString("title", "Community game"),
                description = json.optString("description"),
                sport = json.optString("sport", "Basketball"),
                emoji = json.optString("sport_emoji", json.optString("sportEmoji", "🏆")),
                format = json.optString("game_format", json.optString("format", "pickup")),
                teamCount = json.optInt("team_count", 1),
                skill = json.optString("skill_level", "any"),
                startsAt = json.optString("starts_at", json.optString("startsAt")),
                venue = venueName,
                address = json.optString("venue_address", json.optString("venueAddress")),
                capacity = json.optInt("capacity", 8),
                joined = json.optInt("joined"),
                teamCapacity = json.optInt("team_capacity", 8),
                feePaise = json.optInt("fee_paise", json.optInt("feePaise")),
                courtFeePaise = json.optInt("court_rental_paise", json.optInt("courtRentalPaise")),
                equipmentFeePaise = json.optInt("equipment_referee_paise", json.optInt("equipmentRefereePaise")),
                hostName = json.optString("host_name", json.optString("hostName", "SquadUp host")),
                hostVerified = json.optBoolean("host_verified", json.optBoolean("hostVerified")),
                status = json.optString("status", "published"),
                rules = parsedRules,
                teams = parsedTeams,
                roster = parsedRoster,
                lightTeam = lightNames,
                darkTeam = darkNames,
            )
        }
    }
}

data class SquadTeam(
    val id: String,
    val name: String,
    val number: Int,
    val capacity: Int,
    val joined: Int,
    val status: String,
)

data class SquadSport(val name: String, val slug: String, val emoji: String)
data class SquadPlayer(val id: String, val name: String, val playerCount: Int)

data class ApiFailure(val statusCode: Int, override val message: String) : Exception(message)

class ApiClient(private val baseUrl: String, private val sessionStore: SessionStore) {
    private val socketClient = OkHttpClient.Builder()
        .pingInterval(25, TimeUnit.SECONDS)
        .build()

    suspend fun getSports(): List<SquadSport> {
        val result = request("GET", "/sports", authenticated = false)
        val items = result.optJSONArray("sports") ?: JSONArray()
        return (0 until items.length()).mapNotNull { index ->
            items.optJSONObject(index)?.let {
                SquadSport(it.optString("name"), it.optString("slug"), it.optString("emoji", "🏆"))
            }
        }
    }

    suspend fun getEvents(
        sport: String = "",
        query: String = "",
        from: String = "",
        to: String = "",
    ): List<SquadEvent> {
        val params = listOfNotNull(
            sport.takeIf(String::isNotBlank)?.let { "sport=${encode(it)}" },
            query.takeIf(String::isNotBlank)?.let { "q=${encode(it)}" },
            from.takeIf(String::isNotBlank)?.let { "from=${encode(it)}" },
            to.takeIf(String::isNotBlank)?.let { "to=${encode(it)}" },
        ).joinToString("&")
        val payload = request("GET", "/events${if (params.isBlank()) "" else "?$params"}")
        val events = payload.optJSONArray("events") ?: JSONArray()
        return (0 until events.length()).mapNotNull { events.optJSONObject(it)?.let(SquadEvent::fromJson) }
    }

    suspend fun getEvent(id: String): SquadEvent {
        val payload = request("GET", "/events/$id")
        val event = payload.optJSONObject("event") ?: throw ApiFailure(502, "The server returned an invalid event.")
        val rules = payload.optJSONArray("rules") ?: JSONArray()
        event.put("rules", rules)
        return SquadEvent.fromJson(event)
    }

    suspend fun signup(name: String, email: String, password: String, skill: String): JSONObject {
        val result = request(
            "POST",
            "/auth/signup",
            JSONObject().put("displayName", name).put("email", email)
                .put("password", password).put("skillLevel", skill),
            authenticated = false,
        )
        sessionStore.saveToken(result.getString("token"))
        return result.optJSONObject("user") ?: JSONObject()
    }

    suspend fun login(email: String, password: String): JSONObject {
        val result = request(
            "POST",
            "/auth/login",
            JSONObject().put("email", email).put("password", password),
            authenticated = false,
        )
        sessionStore.saveToken(result.getString("token"))
        return result.optJSONObject("user") ?: JSONObject()
    }

    suspend fun profile(): JSONObject = request("GET", "/profile/me").optJSONObject("user") ?: JSONObject()
    suspend fun profileDetails(): JSONObject = request("GET", "/profile/me")
    suspend fun publicProfile(id: String): JSONObject = request("GET", "/profiles/$id", authenticated = false)

    suspend fun updateProfile(
        name: String,
        city: String,
        bio: String,
        skill: String,
        selectedSports: List<SquadSport>,
        availability: List<Int>,
    ): JSONObject {
        val sportValues = JSONArray().apply {
            selectedSports.forEach { sport ->
                put(
                    JSONObject()
                        .put("slug", sport.slug)
                        .put("skillLevel", skill)
                )
            }
        }
        val availabilityValues = JSONArray().apply {
            availability.forEach { day ->
                put(JSONObject().put("dayOfWeek", day).put("startsAt", "17:00").put("endsAt", "21:00"))
            }
        }
        return request(
            "PATCH",
            "/profile/me",
            JSONObject().put("displayName", name).put("city", city)
                .put("bio", bio).put("skillLevel", skill)
                .put("sports", sportValues).put("availability", availabilityValues),
        ).optJSONObject("user") ?: JSONObject()
    }

    suspend fun createEvent(
        title: String,
        sport: String,
        format: String,
        startsAt: String,
        venue: String,
        address: String,
        city: String,
        capacity: Int,
        feePaise: Int,
        skill: String,
        teamCount: Int,
        rules: List<String>,
    ): SquadEvent {
        val body = JSONObject()
            .put("title", title)
            .put("sport", sport.lowercase().replace(" ", "-"))
            .put("gameFormat", format.lowercase())
            .put("startsAt", startsAt)
            .put("venueName", venue)
            .put("venueAddress", address)
            .put("city", city)
            .put("capacity", capacity)
            .put("minimumPlayers", minOf(2, capacity))
            .put("teamCapacity", 8)
            .put("teamCount", teamCount)
            .put("feePaise", feePaise)
            .put("courtRentalPaise", feePaise)
            .put("equipmentRefereePaise", 0)
            .put("skillLevel", skill.lowercase())
            .put("rules", JSONArray(rules))
        val result = request("POST", "/events", body).optJSONObject("event")
            ?: throw ApiFailure(502, "The server did not return the new event.")
        return SquadEvent.fromJson(result)
    }

    suspend fun register(eventId: String, mode: String, players: Int, teamId: String?): JSONObject {
        val body = JSONObject().put("mode", mode).put("playerCount", players)
        if (teamId != null) body.put("teamId", teamId)
        return request("POST", "/events/$eventId/registrations", body)
    }

    suspend fun acceptInvite(token: String): JSONObject =
        request("POST", "/invites/accept", JSONObject().put("token", token))

    suspend fun createPaymentOrder(registrationId: String): JSONObject =
        request("POST", "/payments/registrations/$registrationId/order", JSONObject())

    suspend fun verifyPayment(paymentId: String, orderId: String, signature: String): JSONObject =
        request(
            "POST",
            "/payments/verify",
            JSONObject()
                .put("razorpay_payment_id", paymentId)
                .put("razorpay_order_id", orderId)
                .put("razorpay_signature", signature),
        )

    suspend fun messages(eventId: String): List<JSONObject> {
        val result = request("GET", "/events/$eventId/messages")
        val items = result.optJSONArray("messages") ?: JSONArray()
        return (0 until items.length()).mapNotNull(items::optJSONObject)
    }

    fun connectChat(eventId: String, onChatMessage: (JSONObject) -> Unit, onError: (String) -> Unit): WebSocket {
        val token = sessionStore.token() ?: throw ApiFailure(401, "Sign in to open the squad chat.")
        val socketUrl = baseUrl.replaceFirst(Regex("^https"), "wss").replaceFirst(Regex("^http"), "ws") +
            "/events/$eventId/chat"
        val request = Request.Builder().url(socketUrl).header("Authorization", "Bearer $token").build()
        return socketClient.newWebSocket(request, object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) {
                val payload = runCatching { JSONObject(text) }.getOrNull() ?: return
                if (payload.optString("type") != "message") return
                payload.optJSONObject("message")?.let { onChatMessage(it) }
            }

            override fun onFailure(webSocket: WebSocket, error: Throwable, response: Response?) {
                onError(error.message ?: "Live chat connection was lost.")
            }
        })
    }

    suspend fun sendMessage(eventId: String, text: String): JSONObject =
        request("POST", "/events/$eventId/messages", JSONObject().put("body", text))
            .optJSONObject("message") ?: JSONObject()

    suspend fun assignTeam(eventId: String, team: String): JSONObject =
        request("PUT", "/events/$eventId/teams", JSONObject().put("team", team))

    fun clearSession() = sessionStore.clear()
    fun hasSession(): Boolean = sessionStore.token() != null

    private suspend fun request(
        method: String,
        path: String,
        body: JSONObject? = null,
        authenticated: Boolean = true,
    ): JSONObject = withContext(Dispatchers.IO) {
        val connection = (URL("$baseUrl$path").openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 12_000
            readTimeout = 20_000
            setRequestProperty("Accept", "application/json")
            if (body != null) setRequestProperty("Content-Type", "application/json; charset=utf-8")
            if (authenticated) sessionStore.token()?.let { setRequestProperty("Authorization", "Bearer $it") }
            if (body != null) doOutput = true
        }
        try {
            if (body != null) connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val result = runCatching { JSONObject(text) }.getOrElse { JSONObject() }
            if (status !in 200..299) throw ApiFailure(status, result.optString("error").ifBlank { "Request failed ($status)." })
            result
        } finally {
            connection.disconnect()
        }
    }

    private fun encode(value: String): String = URLEncoder.encode(value, Charsets.UTF_8.name())
}
