package com.example.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

private val DinoDarkColorScheme = darkColorScheme(
    primary = MoltenAmber,
    onPrimary = ObsidianDeep,
    primaryContainer = LavaEmber,
    onPrimaryContainer = ParchmentCream,
    secondary = FernEmerald,
    onSecondary = ObsidianDeep,
    secondaryContainer = SlateDim,
    onSecondaryContainer = ParchmentCream,
    tertiary = LagoonCyan,
    onTertiary = ObsidianDeep,
    background = ObsidianDeep,
    onBackground = ParchmentCream,
    surface = ObsidianSurface,
    onSurface = ParchmentCream,
    surfaceVariant = SlateDim,
    onSurfaceVariant = StoneMuted,
    outline = ObsidianBorder
)

@Composable
fun DinoRealmTheme(
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = DinoDarkColorScheme,
        typography = DinoTypography,
        content = content
    )
}
