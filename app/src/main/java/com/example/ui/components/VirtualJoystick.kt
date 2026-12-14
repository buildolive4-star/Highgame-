package com.example.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.example.ui.theme.MoltenAmber
import com.example.ui.theme.ObsidianGlass
import kotlin.math.hypot

@Composable
fun VirtualJoystick(
    accentColor: Color = MoltenAmber,
    size: Dp = 112.dp,
    onMove: (dx: Float, dy: Float) -> Unit,
    modifier: Modifier = Modifier
) {
    var knobOffset by remember { mutableStateOf(Offset.Zero) }

    Canvas(
        modifier = modifier
            .size(size)
            .testTag("virtual_joystick")
            .semantics { contentDescription = "Virtual movement joystick for walking character" }
            .pointerInput(Unit) {
                val maxRadius = this.size.width * 0.34f
                detectDragGestures(
                    onDragStart = { start ->
                        val center = Offset(this.size.width / 2f, this.size.height / 2f)
                        val raw = start - center
                        val dist = hypot(raw.x, raw.y)
                        val clamped = if (dist > maxRadius && dist > 0f) {
                            Offset(raw.x / dist * maxRadius, raw.y / dist * maxRadius)
                        } else {
                            raw
                        }
                        knobOffset = clamped
                        onMove(clamped.x / maxRadius, clamped.y / maxRadius)
                    },
                    onDragEnd = {
                        knobOffset = Offset.Zero
                        onMove(0f, 0f)
                    },
                    onDragCancel = {
                        knobOffset = Offset.Zero
                        onMove(0f, 0f)
                    },
                    onDrag = { change, dragAmount ->
                        change.consume()
                        val raw = knobOffset + dragAmount
                        val dist = hypot(raw.x, raw.y)
                        val clamped = if (dist > maxRadius && dist > 0f) {
                            Offset(raw.x / dist * maxRadius, raw.y / dist * maxRadius)
                        } else {
                            raw
                        }
                        knobOffset = clamped
                        onMove(clamped.x / maxRadius, clamped.y / maxRadius)
                    }
                )
            }
    ) {
        val radius = this.size.minDimension / 2f
        val center = Offset(this.size.width / 2f, this.size.height / 2f)

        // Translucent obsidian pad
        drawCircle(
            color = ObsidianGlass,
            radius = radius,
            center = center
        )
        // Outer amber ring
        drawCircle(
            color = accentColor.copy(alpha = 0.45f),
            radius = radius - 1.5.dp.toPx(),
            center = center,
            style = Stroke(width = 2.dp.toPx())
        )
        // Subtle inner guide ring
        drawCircle(
            color = Color.White.copy(alpha = 0.14f),
            radius = radius * 0.52f,
            center = center,
            style = Stroke(width = 1.dp.toPx())
        )
        // Thumbstick knob
        val knobCenter = center + knobOffset
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(accentColor, accentColor.copy(alpha = 0.65f)),
                center = knobCenter,
                radius = radius * 0.36f
            ),
            radius = radius * 0.34f,
            center = knobCenter
        )
        drawCircle(
            color = Color.White.copy(alpha = 0.55f),
            radius = radius * 0.34f,
            center = knobCenter,
            style = Stroke(width = 1.5.dp.toPx())
        )
    }
}
