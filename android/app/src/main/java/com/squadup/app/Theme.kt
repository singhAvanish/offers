package com.squadup.app

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val SquadColors = darkColorScheme(
    primary = Color(0xFF10B981),
    onPrimary = Color(0xFF06251C),
    secondary = Color(0xFF7BD0FF),
    background = Color(0xFF0B1326),
    surface = Color(0xFF131B2E),
    surfaceVariant = Color(0xFF222A3D),
    onBackground = Color(0xFFDAE2FD),
    onSurface = Color(0xFFDAE2FD),
    onSurfaceVariant = Color(0xFF94A3B8),
    error = Color(0xFFFF8077),
)

@Composable
fun SquadTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = SquadColors,
        content = content,
    )
}
