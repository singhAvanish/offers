package com.squadup.app

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowForward
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Explore
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SportsBasketball
import androidx.compose.material.icons.filled.SportsSoccer
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.CancellationException
import okhttp3.WebSocket
import org.json.JSONArray
import org.json.JSONObject
import java.text.NumberFormat
import java.time.Instant
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.TemporalAdjusters
import java.util.Locale

private val Canvas = Color(0xFF0B1326)
private val Panel = Color(0xFF131B2E)
private val PanelRaised = Color(0xFF222A3D)
private val Outline = Color(0xFF30394D)
private val Emerald = Color(0xFF4EDEA3)
private val Muted = Color(0xFF94A3B8)
private val Sky = Color(0xFF7BD0FF)
private val Amber = Color(0xFFF5B544)
private val defaultRules = listOf("Non-marking shoes", "Arrive 10 minutes early", "Fair play", "Bring water")

private enum class Destination { Explore, Details, Tournament, Create, Chat, Profile, Athlete }
private data class AppUser(val id: String, val name: String, val email: String, val skill: String, val city: String) {
    companion object {
        fun fromJson(json: JSONObject) = AppUser(
            json.optString("id"), json.optString("display_name"), json.optString("email"),
            json.optString("skill_level", "intermediate"), json.optString("city", "Bengaluru"),
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SquadApp(
    api: ApiClient,
    paymentVersion: Int,
    paymentMessage: String,
    onCheckout: (JSONObject) -> Unit,
    onShareInvites: (JSONArray) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    var destination by remember { mutableStateOf(Destination.Explore) }
    var user by remember { mutableStateOf<AppUser?>(null) }
    var profileData by remember { mutableStateOf<JSONObject?>(null) }
    var selectedEvent by remember { mutableStateOf<SquadEvent?>(null) }
    var events by remember { mutableStateOf<List<SquadEvent>>(emptyList()) }
    var sports by remember { mutableStateOf<List<SquadSport>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var showAuth by remember { mutableStateOf(false) }
    var authLogin by remember { mutableStateOf(false) }
    var filterSport by remember { mutableStateOf("All sports") }
    var filterDate by remember { mutableStateOf("Today") }
    var search by remember { mutableStateOf("") }
    var registrationMode by remember { mutableStateOf("solo") }
    var playerCount by remember { mutableIntStateOf(2) }
    var selectedTeam by remember { mutableStateOf<SquadTeam?>(null) }
    var chatMessages by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var paymentAlert by remember { mutableIntStateOf(0) }
    var publicProfile by remember { mutableStateOf<JSONObject?>(null) }
    var teamLight by remember { mutableStateOf<List<String>>(emptyList()) }
    var teamDark by remember { mutableStateOf<List<String>>(emptyList()) }

    suspend fun loadFeed() {
        loading = true
        error = ""
        try {
            sports = api.getSports()
            val sport = filterSport.takeUnless { it == "All sports" }?.lowercase()?.replace(" ", "-") ?: ""
            val today = LocalDate.now()
            val startDate = when (filterDate) {
                "Tomorrow" -> today.plusDays(1)
                "Weekend" -> today.with(TemporalAdjusters.nextOrSame(DayOfWeek.SATURDAY))
                else -> today
            }
            val endDate = when (filterDate) {
                "Tomorrow" -> startDate.plusDays(1)
                "Weekend" -> startDate.plusDays(2)
                else -> startDate.plusDays(1)
            }
            val zone = ZoneId.systemDefault()
            events = api.getEvents(
                sport,
                search,
                startDate.atStartOfDay(zone).toInstant().toString(),
                endDate.atStartOfDay(zone).toInstant().toString(),
            )
        } catch (failure: Exception) {
            error = failure.message ?: "Could not load games."
        } finally {
            loading = false
        }
    }

    suspend fun loadSelected(id: String) {
        loading = true
        try {
            selectedEvent = api.getEvent(id)
            destination = if (selectedEvent?.format == "tournament") Destination.Tournament else Destination.Details
            registrationMode = "solo"
            playerCount = 2
            selectedTeam = selectedEvent?.teams?.firstOrNull()
            error = ""
        } catch (failure: Exception) {
            error = failure.message ?: "Could not load this event."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(Unit) {
        loadFeed()
        if (api.hasSession()) {
            runCatching { api.profileDetails() }
                .onSuccess {
                    profileData = it
                    user = AppUser.fromJson(it.optJSONObject("user") ?: JSONObject())
                }
                .onFailure { api.clearSession() }
        }
    }
    LaunchedEffect(paymentVersion) {
        if (paymentVersion > 0 && paymentMessage.isNotBlank()) {
            snackbar.showSnackbar(paymentMessage)
            selectedEvent?.id?.let { runCatching { selectedEvent = api.getEvent(it) } }
            loadFeed()
        }
    }
    LaunchedEffect(destination, selectedEvent?.id) {
        if (destination == Destination.Chat && selectedEvent != null) {
            var socket: WebSocket? = null
            try {
                val eventId = selectedEvent!!.id
                chatMessages = api.messages(eventId)
                socket = api.connectChat(
                    eventId = eventId,
                    onChatMessage = { incoming ->
                        scope.launch {
                            val id = incoming.optString("id")
                            if (chatMessages.none { it.optString("id") == id }) {
                                chatMessages = (chatMessages + incoming).takeLast(100)
                            }
                        }
                    },
                    onError = { message -> scope.launch { snackbar.showSnackbar(message) } },
                )
                awaitCancellation()
            } catch (failure: Exception) {
                if (failure is CancellationException) throw failure
                snackbar.showSnackbar(failure.message ?: "Could not connect to the match lobby.")
            } finally {
                socket?.close(1000, "Left match lobby")
            }
        }
    }
    LaunchedEffect(filterSport, filterDate, search) {
        if (destination == Destination.Explore) {
            delay(250)
            loadFeed()
        }
    }

    val canNavigate = destination in listOf(Destination.Explore, Destination.Create, Destination.Chat, Destination.Profile)
    Scaffold(
        containerColor = Canvas,
        topBar = {
            SquadTopBar(
                title = when (destination) {
                    Destination.Details -> "Event details"
                    Destination.Tournament -> "Tournament registration"
                    Destination.Create -> "Create event"
                    Destination.Chat -> "Squad lobby"
                    Destination.Profile -> "My profile"
                    Destination.Athlete -> "Athlete profile"
                    Destination.Explore -> user?.city?.takeIf(String::isNotBlank) ?: "Bengaluru, India"
                },
                canGoBack = destination in listOf(Destination.Details, Destination.Tournament, Destination.Athlete),
                onBack = { destination = if (destination == Destination.Tournament) Destination.Details else Destination.Explore },
                onProfile = { if (user == null) showAuth = true else destination = Destination.Profile },
            )
        },
        bottomBar = {
            if (canNavigate) {
                NavigationBar(
                    modifier = Modifier.windowInsetsPadding(WindowInsets.navigationBars),
                    containerColor = Panel,
                ) {
                    val active = when (destination) {
                        Destination.Create -> Destination.Create
                        Destination.Chat -> Destination.Chat
                        Destination.Profile -> Destination.Profile
                        else -> Destination.Explore
                    }
                    val navItems = listOf(
                        Triple(Destination.Explore, "Explore", Icons.Default.Explore),
                        Triple(Destination.Create, "Create", Icons.Default.Add),
                        Triple(Destination.Chat, "Squad", Icons.Default.Chat),
                        Triple(Destination.Profile, "Profile", Icons.Default.Person),
                    )
                    navItems.forEach { (screen, label, icon) ->
                        NavigationBarItem(
                            selected = active == screen,
                            onClick = {
                                if (screen == Destination.Profile && user == null) showAuth = true
                                else destination = screen
                            },
                            icon = { Icon(icon, contentDescription = label) },
                            label = { Text(label, fontSize = 10.sp) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = Emerald,
                                selectedTextColor = Emerald,
                                unselectedIconColor = Muted,
                                unselectedTextColor = Muted,
                                indicatorColor = PanelRaised,
                            ),
                        )
                    }
                }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when (destination) {
                Destination.Explore -> ExploreScreen(
                    events = events,
                    sports = sports,
                    loading = loading,
                    error = error,
                    sport = filterSport,
                    date = filterDate,
                    search = search,
                    onSport = { filterSport = it },
                    onDate = { filterDate = it },
                    onSearch = { search = it },
                    onRefresh = { scope.launch { loadFeed() } },
                    onEvent = { scope.launch { loadSelected(it.id) } },
                    onAuth = { showAuth = true },
                )
                Destination.Details -> selectedEvent?.let { event ->
                    EventDetailsScreen(
                        event = event,
                        user = user,
                        onJoin = { mode, count, team ->
                            if (user == null) {
                                showAuth = true
                                scope.launch { snackbar.showSnackbar("Sign in to reserve your place.") }
                            } else {
                                scope.launch {
                                    try {
                                        val registration = api.register(event.id, mode, count, team?.id)
                                        onShareInvites(registration.optJSONArray("inviteTokens") ?: JSONArray())
                                        if (registration.optInt("amountPaise") == 0) {
                                            selectedEvent = api.getEvent(event.id)
                                            snackbar.showSnackbar("You're in! Your free spot is confirmed.")
                                        } else {
                                            val order = api.createPaymentOrder(registration.getString("registrationId"))
                                            onCheckout(order)
                                        }
                                    } catch (failure: Exception) {
                                        snackbar.showSnackbar(failure.message ?: "Could not reserve these spots.")
                                    }
                                }
                            }
                        },
                        onOpenTournament = { destination = Destination.Tournament },
                        onChat = {
                            if (user == null) showAuth = true else destination = Destination.Chat
                        },
                        onPlayer = { player ->
                            scope.launch {
                                runCatching { api.publicProfile(player.id) }
                                    .onSuccess {
                                        publicProfile = it
                                        destination = Destination.Athlete
                                    }
                                    .onFailure { snackbar.showSnackbar(it.message ?: "Could not open player profile.") }
                            }
                        },
                    )
                }
                Destination.Tournament -> selectedEvent?.let { event ->
                    TournamentScreen(
                        event = event,
                        mode = registrationMode,
                        playerCount = playerCount,
                        selectedTeam = selectedTeam,
                        onMode = { registrationMode = it },
                        onCount = { playerCount = it },
                        onTeam = { selectedTeam = it },
                        onRegister = { mode, count, team ->
                            if (user == null) showAuth = true
                            else scope.launch {
                                try {
                                    val registration = api.register(event.id, mode, count, team?.id)
                                    onShareInvites(registration.optJSONArray("inviteTokens") ?: JSONArray())
                                    if (registration.optInt("amountPaise") == 0) {
                                        selectedEvent = api.getEvent(event.id)
                                        snackbar.showSnackbar("You're in! Your free spot is confirmed.")
                                    } else {
                                        val order = api.createPaymentOrder(registration.getString("registrationId"))
                                        onCheckout(order)
                                    }
                                } catch (failure: Exception) {
                                    snackbar.showSnackbar(failure.message ?: "Could not start registration.")
                                }
                            }
                        },
                    )
                }
                Destination.Create -> CreateEventScreen(
                    sports = sports,
                    onPublish = { form ->
                        if (user == null) showAuth = true
                        else scope.launch {
                            try {
                                val created = api.createEvent(
                                    title = form.title,
                                    sport = form.sport,
                                    format = form.format,
                                    startsAt = form.startsAt,
                                    venue = form.venue,
                                    address = form.address,
                                    city = profileData?.optJSONObject("user")?.optString("city").orEmpty().ifBlank { "Bengaluru" },
                                    capacity = form.capacity,
                                    feePaise = form.feeRupees * 100,
                                    skill = form.skill,
                                    teamCount = form.teamCount,
                                    rules = form.rules,
                                )
                                selectedEvent = created
                                destination = if (created.format == "tournament") Destination.Tournament else Destination.Details
                                loadFeed()
                                snackbar.showSnackbar("Your event is live!")
                            } catch (failure: Exception) {
                                snackbar.showSnackbar(failure.message ?: "Could not publish this event.")
                            }
                        }
                    },
                )
                Destination.Chat -> selectedEvent?.let { event ->
                    ChatScreen(
                        event = event,
                        user = user,
                        messages = chatMessages,
                        light = if (teamLight.isEmpty() && teamDark.isEmpty()) event.lightTeam else teamLight,
                        dark = if (teamLight.isEmpty() && teamDark.isEmpty()) event.darkTeam else teamDark,
                        onSend = { message ->
                            scope.launch {
                                try {
                                    val posted = api.sendMessage(event.id, message)
                                    val postedId = posted.optString("id")
                                    if (postedId.isNotBlank() && chatMessages.none { it.optString("id") == postedId }) {
                                        chatMessages = (chatMessages + posted).takeLast(100)
                                    }
                                } catch (failure: Exception) {
                                    snackbar.showSnackbar(failure.message ?: "Could not send your message.")
                                }
                            }
                        },
                        onTeam = { team ->
                            if (user == null) showAuth = true
                            else scope.launch {
                                try {
                                    val result = api.assignTeam(event.id, team)
                                    val teams = result.optJSONArray("teams") ?: JSONArray()
                                    teamLight = emptyList()
                                    teamDark = emptyList()
                                    for (index in 0 until teams.length()) {
                                        val item = teams.optJSONObject(index) ?: continue
                                        val players = item.optJSONArray("players") ?: JSONArray()
                                        val names = (0 until players.length()).mapNotNull { players.optJSONObject(it)?.optString("name") }
                                        if (item.optString("team") == "light") teamLight = names else teamDark = names
                                    }
                                } catch (failure: Exception) {
                                    snackbar.showSnackbar(failure.message ?: "Could not update teams.")
                                }
                            }
                        },
                        onDetails = { destination = Destination.Details },
                    )
                }
                Destination.Profile -> ProfileScreen(
                    user = user,
                    profileData = profileData,
                    sports = sports,
                    onAuth = { showAuth = true },
                    onSignOut = {
                        api.clearSession()
                        user = null
                        profileData = null
                        destination = Destination.Explore
                        scope.launch { snackbar.showSnackbar("You have signed out.") }
                    },
                    onSave = { name, city, bio, skill, selectedSports, availability ->
                        scope.launch {
                            try {
                                val updated = api.updateProfile(name, city, bio, skill, selectedSports, availability)
                                user = AppUser.fromJson(updated)
                                profileData = api.profileDetails()
                                snackbar.showSnackbar("Profile saved.")
                            } catch (failure: Exception) {
                                snackbar.showSnackbar(failure.message ?: "Could not save profile.")
                            }
                        }
                    },
                    onAcceptInvite = { token ->
                        scope.launch {
                            try {
                                val result = api.acceptInvite(token)
                                loadSelected(result.getString("eventId"))
                                snackbar.showSnackbar("Your squad invite has been accepted.")
                            } catch (failure: Exception) {
                                snackbar.showSnackbar(failure.message ?: "Could not accept this invite.")
                            }
                        }
                    },
                )
                Destination.Athlete -> publicProfile?.let { AthleteScreen(it) }
            }
            if (loading && destination == Destination.Explore) {
                CircularProgressIndicator(
                    Modifier.align(Alignment.TopCenter).padding(top = 8.dp).size(22.dp),
                    color = Emerald,
                    strokeWidth = 2.dp,
                )
            }
        }
    }

    if (showAuth) {
        AuthSheet(
            api = api,
            login = authLogin,
            onLoginChange = { authLogin = it },
            onDismiss = { showAuth = false },
            onSignedIn = {
                user = it
                scope.launch {
                    profileData = runCatching { api.profileDetails() }.getOrNull()
                }
                showAuth = false
                scope.launch { snackbar.showSnackbar("Welcome to SquadUp, ${it.name}!") }
            },
            onError = { message -> scope.launch { snackbar.showSnackbar(message) } },
        )
    }
}

@Composable
private fun SquadTopBar(title: String, canGoBack: Boolean, onBack: () -> Unit, onProfile: () -> Unit) {
    androidx.compose.material3.Surface(color = Canvas) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 17.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (canGoBack) {
                IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Back") }
                Spacer(Modifier.width(4.dp))
            }
            BrandMark()
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text("squadup", fontWeight = FontWeight.ExtraBold, letterSpacing = (-1).sp, fontSize = 18.sp)
                if (!canGoBack) Text(title, color = Muted, fontSize = 10.sp)
            }
            if (!canGoBack) {
                Icon(Icons.Default.LocationOn, contentDescription = null, tint = Emerald, modifier = Modifier.size(16.dp))
                Text(title, color = Color(0xFFCBD5E1), fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            IconButton(onClick = onProfile) {
                Box(
                    Modifier.size(34.dp).clip(CircleShape).background(
                        Brush.linearGradient(listOf(Color(0xFF6F5B9A), Color(0xFF285D66))),
                    ),
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Default.Person, contentDescription = "Profile", tint = Color.White, modifier = Modifier.size(20.dp)) }
            }
        }
    }
}

@Composable
private fun BrandMark() {
    Box(
        Modifier.size(34.dp).clip(RoundedCornerShape(topStart = 11.dp, topEnd = 11.dp, bottomEnd = 11.dp, bottomStart = 3.dp))
            .background(Brush.linearGradient(listOf(Emerald, Color(0xFF10B981)))),
        contentAlignment = Alignment.Center,
    ) { Text("SU", color = Canvas, fontSize = 11.sp, fontWeight = FontWeight.Black) }
}

@Composable
private fun PageTitle(eyebrow: String, title: String, subtitle: String? = null) {
    Column(Modifier.padding(bottom = 16.dp)) {
        Text(eyebrow.uppercase(), color = Emerald, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
        Spacer(Modifier.height(5.dp))
        Text(title, fontSize = 27.sp, lineHeight = 32.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-1).sp)
        if (!subtitle.isNullOrBlank()) {
            Spacer(Modifier.height(5.dp))
            Text(subtitle, color = Muted, fontSize = 12.sp, lineHeight = 18.sp)
        }
    }
}

@Composable
private fun ExploreScreen(
    events: List<SquadEvent>,
    sports: List<SquadSport>,
    loading: Boolean,
    error: String,
    sport: String,
    date: String,
    search: String,
    onSport: (String) -> Unit,
    onDate: (String) -> Unit,
    onSearch: (String) -> Unit,
    onRefresh: () -> Unit,
    onEvent: (SquadEvent) -> Unit,
    onAuth: () -> Unit,
) {
    val selectedDateEvents = remember(events, date) {
        val today = java.time.LocalDate.now()
        events.filter { event ->
            runCatching { Instant.parse(event.startsAt).atZone(ZoneId.systemDefault()).toLocalDate() }
                .getOrNull()?.let { eventDate ->
                    when (date) {
                        "Today" -> eventDate == today
                        "Tomorrow" -> eventDate == today.plusDays(1)
                        else -> eventDate.dayOfWeek.value >= 6 || eventDate.dayOfWeek.value == 7
                    }
                } ?: true
        }
    }
    val visibleEvents = remember(selectedDateEvents, sport, search) {
        selectedDateEvents.filter { event ->
            (sport == "All sports" || event.sport.equals(sport, ignoreCase = true) || (sport == "Soccer" && event.sport.contains("Football", true)))
                && (search.isBlank() || "${event.title} ${event.sport} ${event.venue}".contains(search, ignoreCase = true))
        }
    }
    val featured = visibleEvents.firstOrNull() ?: events.firstOrNull()
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 18.dp, bottom = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { PageTitle("Your next game is out there", "Find your people.\nPlay more.", "Pick a game, split the court, meet your next favorite teammates.") }
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = search,
                    onValueChange = onSearch,
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                    leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = Muted) },
                    placeholder = { Text("Search games or venues", fontSize = 12.sp) },
                    shape = RoundedCornerShape(28.dp),
                    colors = fieldColors(),
                )
                IconButton(
                    onClick = onRefresh,
                    modifier = Modifier.size(48.dp).clip(CircleShape).background(PanelRaised),
                ) { Icon(Icons.Default.Tune, contentDescription = "Refresh events", tint = Emerald) }
            }
        }
        item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                (listOf("All sports") + sports.map(SquadSport::name)).forEach { item ->
                    FilterChip(selected = sport == item, onClick = { onSport(item) }, label = { Text(item, fontSize = 10.sp) })
                }
            }
        }
        item {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("Today", "Tomorrow", "Weekend").forEach { item ->
                    FilterChip(
                        modifier = Modifier.weight(1f),
                        selected = date == item,
                        onClick = { onDate(item) },
                        label = { Text(item, fontSize = 10.sp) },
                    )
                }
            }
        }
        item {
            if (featured == null) {
                PanelCard {
                    Text(if (error.isNotBlank()) error else if (loading) "Finding games near you…" else "No games yet. Be the first to host one.")
                    Spacer(Modifier.height(8.dp))
                    if (error.isNotBlank()) OutlinedButton(onClick = onRefresh) { Text("Try again") }
                    if (events.isEmpty()) TextButton(onClick = onAuth) { Text("Set up your player profile") }
                }
            } else {
                FeaturedEventCard(featured, onClick = { onEvent(featured) })
            }
        }
        item { SectionHeading("Games near you", "${visibleEvents.size} available") }
        if (visibleEvents.isEmpty()) {
            item { PanelCard { Text("No games match these filters.", color = Muted) } }
        } else {
            items(visibleEvents, key = { it.id }) { game ->
                EventCard(game, onClick = { onEvent(game) })
            }
        }
    }
}

@Composable
private fun FeaturedEventCard(event: SquadEvent, onClick: () -> Unit) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp))
            .background(Brush.linearGradient(listOf(Color(0xFF091020), Color(0xFF16424A), Color(0xFF17233C))))
            .border(1.dp, Color(0xFF34515A), RoundedCornerShape(22.dp))
            .clickable(onClick = onClick).padding(17.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Pill("${(event.capacity - event.joined).coerceAtLeast(0)} SPOTS LEFT", Amber)
            Text("${event.emoji} ${event.sport.uppercase()}", color = Sky, fontSize = 10.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(37.dp))
        Text(event.format.uppercase(), color = Emerald, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
        Spacer(Modifier.height(5.dp))
        Text(event.title, fontSize = 24.sp, lineHeight = 27.sp, fontWeight = FontWeight.ExtraBold)
        Spacer(Modifier.height(8.dp))
        Text("${event.startsAt.displayWhen()}  ·  ${event.venue}", color = Color(0xFFCAD3E1), fontSize = 10.sp)
        Spacer(Modifier.height(12.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("${event.joined} / ${event.capacity} spots filled", color = Muted, fontSize = 10.sp)
            Text(money(event.feePaise), color = Emerald, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)
        }
        Spacer(Modifier.height(7.dp))
        RosterBar(event.joined, event.capacity)
    }
}

@Composable
private fun EventCard(event: SquadEvent, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(17.dp))
            .background(Panel).border(1.dp, Outline, RoundedCornerShape(17.dp))
            .clickable(onClick = onClick).padding(13.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(72.dp).clip(RoundedCornerShape(14.dp)).background(
                Brush.linearGradient(listOf(Color(0xFF1E474C), Color(0xFF25253F))),
            ),
            contentAlignment = Alignment.Center,
        ) {
            Text(event.emoji, fontSize = 28.sp)
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text("${event.sport.uppercase()} · ${event.format.uppercase()}", color = Emerald, fontSize = 8.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(4.dp))
            Text(event.title, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.height(3.dp))
            Text("${event.startsAt.displayWhen()} · ${event.venue}", color = Muted, fontSize = 9.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.height(8.dp))
            RosterBar(event.joined, event.capacity)
            Spacer(Modifier.height(3.dp))
            Text("${event.joined}/${event.capacity} joined", color = Muted, fontSize = 9.sp)
        }
        Spacer(Modifier.width(9.dp))
        Text(money(event.feePaise), color = Emerald, fontSize = 12.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun EventDetailsScreen(
    event: SquadEvent,
    user: AppUser?,
    onJoin: (String, Int, SquadTeam?) -> Unit,
    onOpenTournament: () -> Unit,
    onChat: () -> Unit,
    onPlayer: (SquadPlayer) -> Unit,
) {
    var mode by remember(event.id) { mutableStateOf("solo") }
    var count by remember(event.id) { mutableIntStateOf(2) }
    var team by remember(event.id) { mutableStateOf(event.teams.firstOrNull()) }
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Box(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp))
                    .background(Brush.linearGradient(listOf(Color(0xFF0B182B), Color(0xFF17434A), Color(0xFF1B2744))))
                    .padding(18.dp),
            ) {
                Column {
                    Pill("${(event.capacity - event.joined).coerceAtLeast(0)} SPOTS LEFT", Amber)
                    Spacer(Modifier.height(24.dp))
                    Text("${event.emoji} ${event.sport.uppercase()} · ${event.format.uppercase()}", color = Sky, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(8.dp))
                    Text(event.title, fontSize = 25.sp, fontWeight = FontWeight.ExtraBold, lineHeight = 29.sp)
                    Spacer(Modifier.height(8.dp))
                    Text("${event.startsAt.displayWhen()}  ·  ${event.venue}", color = Color(0xFFCED8E6), fontSize = 11.sp)
                }
            }
        }
        item {
            PanelCard {
                SectionHeading("Hosted by", if (event.hostVerified) "✓ VERIFIED" else "COMMUNITY HOST")
                Row(verticalAlignment = Alignment.CenterVertically) {
                    PersonBadge(event.hostName)
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text(event.hostName, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        Text("Host · player ratings update after each game", fontSize = 10.sp, color = Muted)
                    }
                    TextButton(onClick = onChat) { Text("Message", color = Sky) }
                }
            }
        }
        item {
            PanelCard {
                SectionHeading("Where we're playing", "COURT")
                Box(
                    Modifier.fillMaxWidth().height(120.dp).clip(RoundedCornerShape(13.dp))
                        .background(Brush.linearGradient(listOf(Color(0xFF162537), Color(0xFF1A393A)))),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Default.LocationOn, contentDescription = "Venue pin", tint = Emerald, modifier = Modifier.size(34.dp))
                }
                Spacer(Modifier.height(9.dp))
                Text(event.address.ifBlank { event.venue }, fontSize = 11.sp, color = Muted)
                Text("Venue navigation will open after location services are connected.", fontSize = 9.sp, color = Muted)
            }
        }
        item {
            PanelCard {
                SectionHeading("Transparent fee breakdown", "INR")
                FeeLine("Court rental share", money(event.courtFeePaise))
                FeeLine("Equipment & referee", money(event.equipmentFeePaise))
                Divider(color = Outline, modifier = Modifier.padding(vertical = 5.dp))
                FeeLine("Total · per player", money(event.feePaise), highlight = true)
                Text("Razorpay checkout. Cancellations follow the 24-hour refund policy.", fontSize = 9.sp, color = Muted)
            }
        }
        item {
            PanelCard {
                SectionHeading("House rules", "${event.rules.size} RULES")
                (event.rules.ifEmpty { defaultRules }).forEach { rule ->
                    Row(Modifier.padding(vertical = 5.dp), verticalAlignment = Alignment.Top) {
                        Icon(Icons.Default.Check, contentDescription = null, tint = Emerald, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(rule, fontSize = 11.sp, color = Color(0xFFC4CDDC))
                    }
                }
            }
        }
        item {
            PanelCard {
                SectionHeading("Confirmed roster", "${event.joined}/${event.capacity}")
                if (event.roster.isEmpty()) Text("Be the first to claim a spot.", color = Muted, fontSize = 11.sp)
                event.roster.forEach { player ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                            .clickable(enabled = player.id.isNotBlank()) { onPlayer(player) }
                            .padding(vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        PersonBadge(player.name, 32)
                        Spacer(Modifier.width(9.dp))
                        Text(player.name, Modifier.weight(1f), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        if (player.playerCount > 1) Pill("${player.playerCount} PLAYERS", Sky)
                    }
                }
            }
        }
        item {
            PanelCard {
                SectionHeading("Join the game", "${(event.capacity - event.joined).coerceAtLeast(0)} spots open")
                if (event.format == "tournament") {
                    Text("Tournament players can register solo, with a partial squad, or buy out a full team.", color = Muted, fontSize = 10.sp)
                    Button(
                        onClick = onOpenTournament,
                        modifier = Modifier.fillMaxWidth().padding(top = 9.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Emerald, contentColor = Canvas),
                    ) { Text("Choose a team →", fontWeight = FontWeight.Bold) }
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                        FilterChip(mode == "solo", onClick = { mode = "solo" }, label = { Text("Solo", fontSize = 10.sp) })
                        FilterChip(mode == "partial_squad", onClick = { mode = "partial_squad" }, label = { Text("Bring a squad", fontSize = 10.sp) })
                    }
                    if (mode == "partial_squad") {
                        Text("Players: $count", color = Muted, fontSize = 11.sp)
                        Slider(value = count.toFloat(), onValueChange = { count = it.toInt().coerceIn(2, 7) }, valueRange = 2f..7f, steps = 4)
                    }
                    Button(
                        onClick = { onJoin(mode, if (mode == "solo") 1 else count, team) },
                        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Emerald, contentColor = Canvas),
                        enabled = event.joined < event.capacity,
                    ) {
                        Text(if (user == null) "Sign in to reserve →" else "Join for ${money(event.feePaise * if (mode == "solo") 1 else count)} →", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
private fun TournamentScreen(
    event: SquadEvent,
    mode: String,
    playerCount: Int,
    selectedTeam: SquadTeam?,
    onMode: (String) -> Unit,
    onCount: (Int) -> Unit,
    onTeam: (SquadTeam) -> Unit,
    onRegister: (String, Int, SquadTeam?) -> Unit,
) {
    val price = event.feePaise * if (mode == "full_team") (selectedTeam?.capacity ?: event.teamCapacity)
        else if (mode == "solo") 1 else playerCount
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            PageTitle("Tournament registration", event.title, "${event.teamCount} teams · ${event.teamCapacity} players per team · up to ${event.teamCount * event.teamCapacity} players")
        }
        item {
            PanelCard {
                SectionHeading("Choose your team", "${event.teams.size} TEAMS")
                event.teams.forEach { item ->
                    val full = item.joined >= item.capacity
                    Surface(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)
                            .clip(RoundedCornerShape(13.dp))
                            .clickable(enabled = !full) { onTeam(item) },
                        color = if (selectedTeam?.id == item.id) Color(0xFF12352F) else PanelRaised,
                    ) {
                        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(item.name, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                Text("${item.joined}/${item.capacity} players · ${if (full) "Roster full" else "${item.capacity - item.joined} open"}", color = Muted, fontSize = 9.sp)
                            }
                            if (item.status == "locked" || full) Pill("LOCKED", Amber)
                            else if (selectedTeam?.id == item.id) Icon(Icons.Default.Check, null, tint = Emerald)
                        }
                    }
                }
            }
        }
        item {
            PanelCard {
                SectionHeading("Registration type", "SLOTS RESERVED FOR 15 MIN")
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    listOf("solo" to "Solo", "partial_squad" to "Partial squad", "full_team" to "Full team").forEach { (value, label) ->
                        FilterChip(mode == value, onClick = { onMode(value) }, label = { Text(label, fontSize = 9.sp) })
                    }
                }
                Spacer(Modifier.height(8.dp))
                if (mode != "solo") {
                    val max = if (mode == "full_team") (selectedTeam?.capacity ?: event.teamCapacity) else 7
                    Text("${if (mode == "full_team") "Team buyout" else "Players in squad"}: ${if (mode == "full_team") max else playerCount}", color = Muted, fontSize = 11.sp)
                    if (mode == "partial_squad") Slider(value = playerCount.toFloat(), onValueChange = { onCount(it.toInt().coerceIn(2, 7)) }, valueRange = 2f..7f, steps = 4)
                    if (mode == "full_team") Text("The entire ${selectedTeam?.capacity ?: event.teamCapacity}-player roster will be reserved.", color = Muted, fontSize = 10.sp)
                }
                TextButton(onClick = { onCount((playerCount - 1).coerceAtLeast(2)) }, enabled = mode == "partial_squad") { Text("−") }
                TextButton(onClick = { onCount((playerCount + 1).coerceAtMost(7)) }, enabled = mode == "partial_squad") { Text("+") }
            }
        }
        item {
            PanelCard {
                SectionHeading("Escrow total", "INR")
                FeeLine("${if (mode == "full_team") selectedTeam?.capacity ?: event.teamCapacity else if (mode == "solo") 1 else playerCount} players × ${money(event.feePaise)}", money(price))
                Text("Payment securely processed with Razorpay. Refunds are handled by the organizer and applicable policy.", fontSize = 10.sp, color = Muted)
                Button(
                    onClick = { onRegister(mode, if (mode == "full_team") selectedTeam?.capacity ?: event.teamCapacity else if (mode == "solo") 1 else playerCount, selectedTeam) },
                    modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
                    enabled = selectedTeam != null && selectedTeam.joined < selectedTeam.capacity,
                    colors = ButtonDefaults.buttonColors(containerColor = Emerald, contentColor = Canvas),
                ) { Text("Register squad · ${money(price)}", fontWeight = FontWeight.Bold) }
            }
        }
    }
}

private data class NewEvent(
    val title: String,
    val sport: String,
    val format: String,
    val startsAt: String,
    val venue: String,
    val address: String,
    val capacity: Int,
    val feeRupees: Int,
    val skill: String,
    val teamCount: Int,
    val rules: List<String>,
)

@Composable
private fun CreateEventScreen(sports: List<SquadSport>, onPublish: (NewEvent) -> Unit) {
    var sport by remember { mutableStateOf("Basketball") }
    var format by remember { mutableStateOf("pickup") }
    var title by remember { mutableStateOf("") }
    var date by remember {
        mutableStateOf(java.time.LocalDate.now().plusDays(1).toString())
    }
    var time by remember { mutableStateOf("18:30") }
    var venue by remember { mutableStateOf("") }
    var address by remember { mutableStateOf("") }
    var capacity by remember { mutableIntStateOf(10) }
    var fee by remember { mutableStateOf("800") }
    var skill by remember { mutableStateOf("Any") }
    var teamCount by remember { mutableIntStateOf(5) }
    val selectedRules = remember { mutableStateListOf(*defaultRules.toTypedArray()) }
    var customRule by remember { mutableStateOf("") }
    var formError by remember { mutableStateOf("") }
    val tournament = format == "tournament"
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { PageTitle("Host a game", "Bring the squad together.", "Pick a sport, lock in the court, and publish clear rules and costs.") }
        item {
            PanelCard {
                SectionHeading("01 · Sport & game format", "EVENT BASICS")
                PickerField("Sport", sport, sports.map(SquadSport::name).ifEmpty { listOf("Basketball") }) { sport = it }
                Spacer(Modifier.height(10.dp))
                PickerField("Format", format.replaceFirstChar(Char::uppercase), listOf("Pickup", "Tournament", "Drills", "League")) {
                    format = it.lowercase()
                    if (it == "Tournament") {
                        capacity = teamCount * 8
                    } else {
                        teamCount = 1
                        capacity = 10
                    }
                }
                Spacer(Modifier.height(10.dp))
                SquadField(title, { title = it }, "Event name", "Friday Night Hoops")
            }
        }
        item {
            PanelCard {
                SectionHeading("02 · Date, time & location", "VENUE")
                SquadField(date, { date = it }, "Date · YYYY-MM-DD", "2026-12-31")
                Spacer(Modifier.height(8.dp))
                SquadField(time, { time = it }, "Start time · 24-hour clock", "18:30")
                Spacer(Modifier.height(8.dp))
                SquadField(venue, { venue = it }, "Venue name", "Mission Bay Courts")
                Spacer(Modifier.height(8.dp))
                SquadField(address, { address = it }, "Court address", "Street, city, postal code")
                Spacer(Modifier.height(8.dp))
                Text("Select a verified court and add location later from event details.", fontSize = 9.sp, color = Muted)
            }
        }
        item {
            PanelCard {
                SectionHeading("03 · Roster & cost", if (tournament) "MULTI-TEAM" else "PLAYER LIMIT")
                CounterField("Maximum players", capacity, minOf(2, capacity), if (tournament) 500 else 30) {
                    capacity = it
                    if (tournament) teamCount = ((it + 7) / 8).coerceAtLeast(1)
                }
                if (tournament) {
                    Spacer(Modifier.height(8.dp))
                    CounterField("Teams · 8 players each", teamCount, 2, 64) {
                        teamCount = it
                        capacity = it * 8
                    }
                }
                Spacer(Modifier.height(10.dp))
                SquadField(fee, { fee = it.filter(Char::isDigit) }, "Fee per player · ₹", "800")
                Spacer(Modifier.height(9.dp))
                PickerField("Skill requirement", skill, listOf("Any", "Casual", "Intermediate", "Competitive")) { skill = it }
                Spacer(Modifier.height(9.dp))
                Text("Total pool estimate · ${money((fee.toIntOrNull() ?: 0) * 100 * capacity)}", color = Emerald, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
        }
        item {
            PanelCard {
                SectionHeading("04 · House rules & gear", "EXPECTATIONS")
                defaultRules.forEach { rule ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Switch(checked = rule in selectedRules, onCheckedChange = { checked ->
                            if (checked) selectedRules.add(rule) else selectedRules.remove(rule)
                        })
                        Spacer(Modifier.width(7.dp))
                        Text(rule, color = Color(0xFFCAD4E2), fontSize = 11.sp)
                    }
                }
                Spacer(Modifier.height(8.dp))
                SquadField(customRule, { customRule = it }, "Add a custom rule", "Bring a dark jersey")
            }
        }
        item {
            PanelCard {
                Text("Money safety", color = Emerald, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(5.dp))
                Text("Players pay through Razorpay. Server-side payment verification and event cancellation policies protect the roster.", color = Muted, fontSize = 10.sp, lineHeight = 15.sp)
                if (formError.isNotBlank()) {
                    Spacer(Modifier.height(8.dp))
                    Text(formError, color = MaterialTheme.colorScheme.error, fontSize = 10.sp)
                }
                Button(
                    onClick = {
                        try {
                            val localDate = java.time.LocalDate.parse(date)
                            val localTime = java.time.LocalTime.parse(time)
                            val start = java.time.LocalDateTime.of(localDate, localTime).atZone(ZoneId.systemDefault()).toInstant()
                            val titleValue = title.trim()
                            val feeValue = fee.toIntOrNull()
                            if (titleValue.length < 3 || venue.isBlank() || address.isBlank()) error("Add an event name and venue.")
                            if (start <= Instant.now()) error("Choose a future date and time.")
                            if (feeValue == null) error("Enter a valid entry fee.")
                            if (tournament && capacity > teamCount * 8) error("Reduce the player limit to fit the teams.")
                            formError = ""
                            val rules = (selectedRules.toList() + customRule.trim().takeIf(String::isNotBlank)).filterNotNull()
                            onPublish(NewEvent(titleValue, sport, format, start.toString(), venue.trim(), address.trim(), capacity, feeValue, skill, if (tournament) teamCount else 1, rules))
                        } catch (failure: Exception) {
                            formError = failure.message ?: "Check the event details."
                        }
                    },
                    modifier = Modifier.fillMaxWidth().padding(top = 14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Emerald, contentColor = Canvas),
                ) { Text("Publish event →", fontWeight = FontWeight.Bold) }
            }
        }
    }
}

@Composable
private fun ChatScreen(
    event: SquadEvent,
    user: AppUser?,
    messages: List<JSONObject>,
    light: List<String>,
    dark: List<String>,
    onSend: (String) -> Unit,
    onTeam: (String) -> Unit,
    onDetails: () -> Unit,
) {
    var message by remember(event.id) { mutableStateOf("") }
    val scroll = rememberScrollState()
    Column(Modifier.fillMaxSize().padding(horizontal = 15.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        PanelCard {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Pill(event.startsAt.countdown(), Emerald)
                    Spacer(Modifier.height(8.dp))
                    Text(event.title, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    Text("${event.venue} · ${event.startsAt.displayWhen()}", color = Muted, fontSize = 9.sp)
                }
                TextButton(onClick = onDetails) { Text("Event ↗", color = Sky, fontSize = 10.sp) }
            }
        }
        PanelCard {
            Text("📣  HOST ANNOUNCEMENT", color = Sky, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
            Spacer(Modifier.height(5.dp))
            Text("Bring light and dark jerseys. Check in with ${event.hostName} when you arrive.", color = Color(0xFFCAD4E2), fontSize = 11.sp)
        }
        Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(9.dp)) {
            PanelCard(Modifier.weight(1f)) {
                Text("TEAM LIGHT", color = Sky, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                Text(if (light.isEmpty()) "0 players" else light.joinToString(" · "), color = Muted, fontSize = 9.sp)
                OutlinedButton(onClick = { onTeam("light") }, contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)) {
                    Text("Join", fontSize = 9.sp)
                }
            }
            PanelCard(Modifier.weight(1f)) {
                Text("TEAM DARK", color = Emerald, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                Text(if (dark.isEmpty()) "0 players" else dark.joinToString(" · "), color = Muted, fontSize = 9.sp)
                OutlinedButton(onClick = { onTeam("dark") }, contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)) {
                    Text("Join", fontSize = 9.sp)
                }
            }
        }
        Text("LIVE MATCH CHAT · 3-SECOND SYNC", color = Muted, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
        Column(
            Modifier.weight(1.4f).fillMaxWidth().verticalScroll(scroll),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            messages.forEach { item ->
                val mine = item.optString("user_id") == user?.id
                Column(
                    Modifier.fillMaxWidth(),
                    horizontalAlignment = if (mine) Alignment.End else Alignment.Start,
                ) {
                    Text(item.optString("sender_name"), color = if (mine) Emerald else Muted, fontSize = 9.sp)
                    Surface(
                        shape = RoundedCornerShape(13.dp),
                        color = if (mine) Color(0xFF12352F) else PanelRaised,
                    ) {
                        Text(item.optString("body"), Modifier.padding(horizontal = 12.dp, vertical = 8.dp), fontSize = 11.sp)
                    }
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = message,
                onValueChange = { message = it.take(500) },
                modifier = Modifier.weight(1f),
                placeholder = { Text("Message the squad…", fontSize = 11.sp) },
                singleLine = true,
                shape = RoundedCornerShape(28.dp),
                colors = fieldColors(),
            )
            IconButton(
                onClick = { if (message.isNotBlank()) { onSend(message.trim()); message = "" } },
                modifier = Modifier.clip(CircleShape).background(Emerald),
            ) { Icon(Icons.Default.ArrowForward, contentDescription = "Send message", tint = Canvas) }
        }
    }
}

@Composable
private fun ProfileScreen(
    user: AppUser?,
    profileData: JSONObject?,
    sports: List<SquadSport>,
    onAuth: () -> Unit,
    onSignOut: () -> Unit,
    onSave: (String, String, String, String, List<SquadSport>, List<Int>) -> Unit,
    onAcceptInvite: (String) -> Unit,
) {
    val profile = profileData?.optJSONObject("user") ?: JSONObject()
    var displayName by remember(user?.id) { mutableStateOf(user?.name.orEmpty()) }
    var city by remember(profileData) { mutableStateOf(profile.optString("city", "Bengaluru")) }
    var bio by remember(profileData) { mutableStateOf(profile.optString("bio")) }
    var inviteToken by remember { mutableStateOf("") }
    var skill by remember(user?.skill) { mutableStateOf(user?.skill?.replaceFirstChar(Char::uppercase) ?: "Intermediate") }
    val selectedSports = remember(profileData) {
        val selected = mutableStateListOf<SquadSport>()
        val profileSports = profileData?.optJSONArray("sports") ?: JSONArray()
        for (index in 0 until profileSports.length()) {
            val item = profileSports.optJSONObject(index) ?: continue
            sports.firstOrNull { it.slug == item.optString("slug") }?.let(selected::add)
        }
        selected
    }
    val availableDays = remember(profileData) {
        val selected = mutableStateListOf<Int>()
        val slots = profileData?.optJSONArray("availability") ?: JSONArray()
        for (index in 0 until slots.length()) {
            val day = slots.optJSONObject(index)?.optInt("day_of_week")
            if (day != null) selected.add(day)
        }
        selected
    }
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { PageTitle("Player card", "Your game. Your profile.", "Build a trusted reputation with every game you play.") }
        if (user == null) {
            item {
                PanelCard {
                    Text("Sign in to save your stats, set your sports preferences, and build your player profile.", color = Muted, fontSize = 12.sp)
                    Button(onClick = onAuth, modifier = Modifier.fillMaxWidth().padding(top = 12.dp), colors = ButtonDefaults.buttonColors(containerColor = Emerald, contentColor = Canvas)) {
                        Text("Sign in / sign up")
                    }
                }
            }
        } else {
            item {
                PanelCard {
                    SectionHeading("Accept a teammate invite", "15 MIN HOLD")
                    SquadField(inviteToken, { inviteToken = it }, "Invite code", "Paste the code from your teammate")
                    Button(
                        onClick = { onAcceptInvite(inviteToken.trim()) },
                        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                        enabled = inviteToken.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(containerColor = Emerald, contentColor = Canvas),
                    ) { Text("Accept invite", fontWeight = FontWeight.Bold) }
                }
            }
            item {
                PanelCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        PersonBadge(user.name, 58)
                        Spacer(Modifier.width(12.dp))
                        Column {
                            Text(user.name, fontSize = 19.sp, fontWeight = FontWeight.ExtraBold)
                            Text(user.skill.replaceFirstChar(Char::uppercase) + " · SquadUp athlete", color = Muted, fontSize = 10.sp)
                        }
                    }
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MetricCard("RELIABILITY", "${profile.optDouble("reliability_score", 100.0).toInt()}%", "Attendance", Modifier.weight(1f))
                    MetricCard("FAIR PLAY", String.format(Locale.US, "%.1f", profile.optDouble("fair_play_rating", 5.0)), "Peer rated", Modifier.weight(1f))
                    MetricCard("XP", profile.optInt("xp").toString(), "Lifetime", Modifier.weight(1f))
                }
            }
            item {
                PanelCard {
                    SectionHeading("Your details", "EDIT PROFILE")
                    SquadField(displayName, { displayName = it }, "Display name", "Your name")
                    Spacer(Modifier.height(8.dp))
                    SquadField(city, { city = it }, "City", "City")
                    Spacer(Modifier.height(8.dp))
                    SquadField(bio, { bio = it }, "Bio", "What do you bring to the game?")
                    Spacer(Modifier.height(8.dp))
                    PickerField("Skill level", skill, listOf("Casual", "Intermediate", "Competitive")) { skill = it }
                    Spacer(Modifier.height(10.dp))
                    Text("Sports you play", color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(5.dp))
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        sports.forEach { sport ->
                            FilterChip(
                                selected = sport in selectedSports,
                                onClick = {
                                    if (sport in selectedSports) selectedSports.remove(sport) else selectedSports.add(sport)
                                },
                                label = { Text("${sport.emoji} ${sport.name}", fontSize = 9.sp) },
                            )
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    Text("Usually available · 5–9 PM", color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat").forEachIndexed { index, day ->
                            FilterChip(
                                selected = index in availableDays,
                                onClick = {
                                    if (index in availableDays) availableDays.remove(index) else availableDays.add(index)
                                },
                                label = { Text(day, fontSize = 9.sp) },
                            )
                        }
                    }
                    Button(
                        onClick = { onSave(displayName.trim(), city.trim(), bio.trim(), skill.lowercase(), selectedSports.toList(), availableDays.toList()) },
                        modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Emerald, contentColor = Canvas),
                    ) { Text("Save profile", fontWeight = FontWeight.Bold) }
                }
            }
            item {
                PanelCard {
                    SectionHeading("Sports & preferences", "PERSONALIZE")
                    val ratings = profileData?.optJSONArray("ratings") ?: JSONArray()
                    if (ratings.length() == 0) Text("Skill ratings appear after verified matches and teammate endorsements.", color = Muted, fontSize = 10.sp)
                    for (index in 0 until ratings.length()) {
                        val rating = ratings.optJSONObject(index) ?: continue
                        Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("${rating.optString("sport")} · ${rating.optString("category").replace("_", " ")}", color = Color(0xFFCAD4E2), fontSize = 9.sp)
                            Text("${rating.optDouble("rating").toInt()}/100", color = Emerald, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
            item {
                PanelCard {
                    val achievements = profileData?.optJSONArray("achievements") ?: JSONArray()
                    SectionHeading("Trophy cabinet", "${achievements.length()} BADGES")
                    if (achievements.length() == 0) Text("Achievements unlock as you play.", color = Muted, fontSize = 10.sp)
                    for (index in 0 until achievements.length()) {
                        val item = achievements.optJSONObject(index) ?: continue
                        Text("${item.optString("icon")} ${item.optString("name")}", fontSize = 10.sp, modifier = Modifier.padding(vertical = 4.dp))
                    }
                }
            }
            item {
                OutlinedButton(onClick = onSignOut, modifier = Modifier.fillMaxWidth()) { Text("Sign out", color = MaterialTheme.colorScheme.error) }
            }
        }
    }
}

@Composable
private fun AthleteScreen(profileResponse: JSONObject) {
    val profile = profileResponse.optJSONObject("profile") ?: profileResponse
    val achievements = profile.optJSONArray("achievements") ?: JSONArray()
    val reviews = profile.optJSONArray("reviews") ?: JSONArray()
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            PageTitle("Athlete profile", profile.optString("display_name", "SquadUp athlete"), profile.optString("city", "Local player"))
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MetricCard("RELIABILITY", "${profile.optDouble("reliability_score", 100.0).toInt()}%", "Attendance", Modifier.weight(1f))
                MetricCard("FAIR PLAY", String.format(Locale.US, "%.1f", profile.optDouble("fair_play_rating", 5.0)), "Peer rated", Modifier.weight(1f))
                MetricCard("XP", profile.optInt("xp").toString(), "Lifetime", Modifier.weight(1f))
            }
        }
        item {
            PanelCard {
                SectionHeading("Trophy cabinet", "${achievements.length()} BADGES")
                if (achievements.length() == 0) Text("Achievements unlock as you play.", color = Muted, fontSize = 11.sp)
                for (index in 0 until achievements.length()) {
                    val achievement = achievements.optJSONObject(index) ?: continue
                    Text("${achievement.optString("icon")}  ${achievement.optString("name")}", fontSize = 11.sp, modifier = Modifier.padding(vertical = 5.dp))
                }
            }
        }
        item {
            PanelCard {
                SectionHeading("Teammate reviews", "${reviews.length()} REVIEWS")
                if (reviews.length() == 0) Text("Verified reviews appear after games.", color = Muted, fontSize = 11.sp)
                for (index in 0 until reviews.length()) {
                    val review = reviews.optJSONObject(index) ?: continue
                    Text("★ ${review.optInt("fair_play_score")} · ${review.optString("reviewer_name")}", fontSize = 11.sp, color = Emerald)
                    Text(review.optString("comment"), fontSize = 10.sp, color = Muted)
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AuthSheet(
    api: ApiClient,
    login: Boolean,
    onLoginChange: (Boolean) -> Unit,
    onDismiss: () -> Unit,
    onSignedIn: (AppUser) -> Unit,
    onError: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var skill by remember { mutableStateOf("Intermediate") }
    var busy by remember { mutableStateOf(false) }
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = Panel) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            BrandMark()
            Spacer(Modifier.height(10.dp))
            Text(if (login) "Welcome back" else "Join the Squad 🏆", fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
            Text("Find pickup games, split court fees, and play more.", color = Muted, fontSize = 11.sp)
            Spacer(Modifier.height(13.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(!login, onClick = { onLoginChange(false) }, label = { Text("Sign up") })
                FilterChip(login, onClick = { onLoginChange(true) }, label = { Text("Log in") })
            }
            if (!login) {
                SquadField(name, { name = it }, "Your name", "Alex Morgan")
                Spacer(Modifier.height(8.dp))
            }
            SquadField(email, { email = it }, "Email address", "you@example.com")
            Spacer(Modifier.height(8.dp))
            SquadField(password, { password = it }, "Password · at least 10 characters", "••••••••••")
            if (!login) {
                Spacer(Modifier.height(10.dp))
                Text("Your level", Modifier.align(Alignment.Start), color = Muted, fontSize = 10.sp)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    listOf("Casual", "Intermediate", "Competitive").forEach {
                        FilterChip(skill == it, onClick = { skill = it }, label = { Text(it, fontSize = 9.sp) })
                    }
                }
            }
            Spacer(Modifier.height(12.dp))
            Button(
                onClick = {
                    if (busy) return@Button
                    busy = true
                    scope.launch {
                        try {
                            val result = if (login) api.login(email.trim(), password)
                                else api.signup(name.trim(), email.trim(), password, skill.lowercase())
                            onSignedIn(AppUser.fromJson(result))
                        } catch (failure: Exception) {
                            onError(failure.message ?: "Could not sign in.")
                        } finally {
                            busy = false
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth(),
                enabled = !busy,
                colors = ButtonDefaults.buttonColors(containerColor = Emerald, contentColor = Canvas),
            ) {
                if (busy) CircularProgressIndicator(Modifier.size(18.dp), color = Canvas, strokeWidth = 2.dp)
                else Text(if (login) "Log in →" else "Create my account →", fontWeight = FontWeight.Bold)
            }
            Text("Social sign-in and phone OTP require provider credentials and are not enabled yet.", Modifier.padding(top = 10.dp, bottom = 20.dp), color = Muted, fontSize = 9.sp, lineHeight = 14.sp)
        }
    }
}

@Composable
private fun PanelCard(
    modifier: Modifier = Modifier,
    content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
) {
    Column(
        modifier.fillMaxWidth().clip(RoundedCornerShape(17.dp))
            .background(Panel).border(1.dp, Outline, RoundedCornerShape(17.dp))
            .padding(15.dp),
        content = content,
    )
}

@Composable
private fun SectionHeading(title: String, badge: String = "") {
    Row(
        Modifier.fillMaxWidth().padding(bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(title, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        if (badge.isNotBlank()) Text(badge.uppercase(), color = Emerald, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = .7.sp)
    }
}

@Composable
private fun Pill(text: String, color: Color = Emerald) {
    Box(
        Modifier.clip(CircleShape).background(color.copy(alpha = .13f))
            .border(1.dp, color.copy(alpha = .2f), CircleShape)
            .padding(horizontal = 9.dp, vertical = 5.dp),
    ) { Text(text, color = color, fontSize = 8.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = .5.sp) }
}

@Composable
private fun RosterBar(joined: Int, capacity: Int) {
    val progress = if (capacity <= 0) 0f else (joined.toFloat() / capacity).coerceIn(0f, 1f)
    Box(Modifier.fillMaxWidth().height(4.dp).clip(CircleShape).background(Outline)) {
        Box(
            Modifier.fillMaxWidth(progress).height(4.dp).clip(CircleShape)
                .background(Brush.horizontalGradient(listOf(Color(0xFF10B981), Emerald))),
        )
    }
}

@Composable
private fun FeeLine(label: String, amount: String, highlight: Boolean = false) {
    Row(Modifier.fillMaxWidth().padding(vertical = 7.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = if (highlight) Color.White else Muted, fontSize = if (highlight) 11.sp else 10.sp, fontWeight = if (highlight) FontWeight.Bold else FontWeight.Normal)
        Text(amount, color = if (highlight) Emerald else Color.White, fontSize = if (highlight) 16.sp else 11.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun PersonBadge(name: String, size: Int = 42) {
    Box(
        Modifier.size(size.dp).clip(CircleShape)
            .background(Brush.linearGradient(listOf(Color(0xFF836B9E), Color(0xFF35636B)))),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            name.split(" ").mapNotNull(String::firstOrNull).take(2).joinToString("").uppercase(),
            color = Color.White,
            fontSize = (size / 3.7).sp,
            fontWeight = FontWeight.ExtraBold,
        )
    }
}

@Composable
private fun MetricCard(label: String, value: String, detail: String, modifier: Modifier = Modifier) {
    Column(
        modifier.clip(RoundedCornerShape(14.dp)).background(Panel)
            .border(1.dp, Outline, RoundedCornerShape(14.dp)).padding(10.dp),
    ) {
        Text(label, color = Muted, fontSize = 7.sp, fontWeight = FontWeight.Bold, letterSpacing = .4.sp)
        Spacer(Modifier.height(5.dp))
        Text(value, color = Emerald, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
        Text(detail, color = Muted, fontSize = 7.sp)
    }
}

@Composable
private fun SquadField(value: String, onValue: (String) -> Unit, label: String, placeholder: String) {
    OutlinedTextField(
        value = value,
        onValueChange = onValue,
        modifier = Modifier.fillMaxWidth(),
        label = { Text(label, fontSize = 10.sp) },
        placeholder = { Text(placeholder, fontSize = 10.sp, color = Muted) },
        singleLine = true,
        shape = RoundedCornerShape(11.dp),
        colors = fieldColors(),
    )
}

@Composable
private fun PickerField(label: String, selected: String, values: List<String>, onSelect: (String) -> Unit) {
    Column {
        Text(label, color = Muted, fontSize = 9.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(5.dp))
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            values.forEach { value ->
                FilterChip(
                    selected = selected.equals(value, ignoreCase = true),
                    onClick = { onSelect(value) },
                    label = { Text(value, fontSize = 9.sp) },
                )
            }
        }
    }
}

@Composable
private fun CounterField(label: String, value: Int, minimum: Int, maximum: Int, onValue: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), color = Muted, fontSize = 10.sp)
        OutlinedButton(onClick = { onValue((value - 1).coerceAtLeast(minimum)) }, enabled = value > minimum) { Text("−") }
        Text(value.toString(), Modifier.padding(horizontal = 9.dp), fontWeight = FontWeight.Bold)
        OutlinedButton(onClick = { onValue((value + 1).coerceAtMost(maximum)) }, enabled = value < maximum) { Text("+") }
    }
}

@Composable
private fun fieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = Sky,
    unfocusedBorderColor = Outline,
    focusedLabelColor = Sky,
    unfocusedLabelColor = Muted,
    cursorColor = Emerald,
    focusedTextColor = Color.White,
    unfocusedTextColor = Color.White,
    focusedContainerColor = Color(0xFF0E172A),
    unfocusedContainerColor = Color(0xFF0E172A),
)

private fun money(paise: Int): String {
    val amount = paise / 100.0
    return NumberFormat.getCurrencyInstance(Locale("en", "IN")).format(amount)
}

private fun String.displayWhen(): String = runCatching {
    val instant = Instant.parse(this)
    DateTimeFormatter.ofPattern("EEE, d MMM · h:mm a", Locale.getDefault())
        .format(instant.atZone(ZoneId.systemDefault()))
}.getOrDefault(this)

private fun String.countdown(): String = runCatching {
    val minutes = ((Instant.parse(this).toEpochMilli() - System.currentTimeMillis()) / 60_000).coerceAtLeast(0)
    val hours = minutes / 60
    "Game in ${hours}h ${minutes % 60}m"
}.getOrDefault("Upcoming game")
