package org.vergecommon.app.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.Image
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import java.text.DateFormat
import java.util.Date
import org.vergecommon.app.AppStores
import org.vergecommon.app.R
import org.vergecommon.app.core.SocialProvider

val LocalStores = staticCompositionLocalOf<AppStores> { error("stores") }

private val light = lightColorScheme(
    primary = Color(0xFF17513B), onPrimary = Color.White, primaryContainer = Color(0xFFDDEBD9), onPrimaryContainer = Color(0xFF0B2A1E),
    secondary = Color(0xFF4F7A2B), secondaryContainer = Color(0xFFDDEBCB), onSecondaryContainer = Color(0xFF1B2E0B),
    background = Color(0xFFF4F1EA), onBackground = Color(0xFF16201A), surface = Color(0xFFF4F1EA), onSurface = Color(0xFF16201A),
    surfaceContainer = Color(0xFFE9EADF), surfaceContainerLow = Color.White, onSurfaceVariant = Color(0xFF4B574F), outline = Color(0xFF75817A),
)
private val dark = darkColorScheme(
    primary = Color(0xFF9AD3B5), onPrimary = Color(0xFF07301F), primaryContainer = Color(0xFF1F4A37), onPrimaryContainer = Color(0xFFD5E8DC),
    secondary = Color(0xFFB5D491), secondaryContainer = Color(0xFF37501F), onSecondaryContainer = Color(0xFFDDEBCB),
    background = Color(0xFF10150F), onBackground = Color(0xFFE2E8E1), surface = Color(0xFF10150F), onSurface = Color(0xFFE2E8E1),
    surfaceContainer = Color(0xFF1A211A), surfaceContainerLow = Color(0xFF1A211A), onSurfaceVariant = Color(0xFFBEC9C0), outline = Color(0xFF88938B),
)

@Composable fun VergeTheme(content: @Composable () -> Unit) =
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) dark else light, content = content)

@Composable fun Page(state: LazyListState = rememberLazyListState(), content: LazyListScope.() -> Unit) = Box(Modifier.fillMaxSize(), Alignment.TopCenter) {
    LazyColumn(
        Modifier.widthIn(max = 680.dp).fillMaxSize().imePadding(), state,
        contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp), content = content,
    )
}
@Composable fun Block(title: String? = null, content: @Composable ColumnScope.() -> Unit) = Card(
    Modifier.fillMaxWidth(), RoundedCornerShape(16.dp),
    CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow, contentColor = MaterialTheme.colorScheme.onSurface),
) {
    Column(Modifier.fillMaxWidth().padding(16.dp), Arrangement.spacedBy(8.dp)) {
        if (title != null) Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
        content()
    }
}
fun LazyListScope.section(title: String? = null, content: @Composable ColumnScope.() -> Unit) = item { Block(title, content) }

@Composable fun Body(text: String) = Text(text, style = MaterialTheme.typography.bodyLarge)
@Composable fun Name(text: String) = Text(text, style = MaterialTheme.typography.titleMedium)
@Composable fun Note(text: String) = Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
@Composable fun Problem(text: String) = Text(text, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyLarge)
@Composable fun Notice(text: String) = Text(text, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = MaterialTheme.typography.bodyLarge)
@Composable fun Working(text: String) = Row(Modifier.padding(vertical = 4.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
    CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp); Text(text)
}
@Composable fun Primary(text: String, enabled: Boolean = true, onClick: () -> Unit) =
    Button(onClick, Modifier.fillMaxWidth().heightIn(min = 48.dp), enabled) { Text(text) }
@Composable fun Action(text: String, enabled: Boolean = true, onClick: () -> Unit) =
    OutlinedButton(onClick, Modifier.fillMaxWidth().heightIn(min = 48.dp), enabled) { Text(text) }
@Composable fun SocialButton(provider: SocialProvider, enabled: Boolean, onClick: () -> Unit) =
    OutlinedButton(onClick, Modifier.fillMaxWidth().heightIn(min = 48.dp), enabled) {
        if (provider == SocialProvider.Google) Image(painterResource(R.drawable.google_mark), null, Modifier.size(20.dp))
        else Icon(painterResource(R.drawable.apple_mark), null, Modifier.size(20.dp))
        Spacer(Modifier.width(8.dp)); Text("Continue with ${provider.name}")
    }
@Composable fun Quiet(text: String, enabled: Boolean = true, onClick: () -> Unit) =
    TextButton(onClick, Modifier.heightIn(min = 48.dp), enabled, contentPadding = PaddingValues(horizontal = 4.dp)) { Text(text) }
@Composable fun Danger(text: String, enabled: Boolean = true, onClick: () -> Unit) =
    TextButton(onClick, Modifier.heightIn(min = 48.dp), enabled, colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error), contentPadding = PaddingValues(horizontal = 4.dp)) { Text(text) }

/** Website pages open in the person's own browser, inside the app where it supports that. */
@Composable fun WebLink(text: String, url: String) {
    val context = LocalContext.current
    Quiet("$text ↗") { openWeb(context, url) }
}
/** False when the phone has no browser. */
/** Always a browser: a co-op's public page would otherwise open this app again. */
fun openWeb(context: Context, url: String) = try {
    val browser = CustomTabsClient.getPackageName(context, null)
    if (browser != null) CustomTabsIntent.Builder().setShowTitle(true).build().apply { intent.setPackage(browser) }.launchUrl(context, url.toUri())
    else context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri()).apply { selector = Intent(Intent.ACTION_VIEW, Uri.fromParts("https", "", null)).addCategory(Intent.CATEGORY_BROWSABLE) })
    true
} catch (_: ActivityNotFoundException) { false }
fun sendMail(context: Context, address: String) {
    try { context.startActivity(Intent(Intent.ACTION_SENDTO, Uri.fromParts("mailto", address, null))) } catch (_: ActivityNotFoundException) { }
}

@Composable fun Field(
    value: String, onChange: (String) -> Unit, label: String, enabled: Boolean = true, lines: Int = 1, secret: Boolean = false,
    maximum: Int? = null, keyboard: KeyboardType = KeyboardType.Text, capitals: KeyboardCapitalization = KeyboardCapitalization.Sentences,
) = OutlinedTextField(
    value, onChange, Modifier.fillMaxWidth(), enabled = enabled, label = { Text(label) }, singleLine = lines == 1, minLines = lines, maxLines = if (lines == 1) 1 else lines * 3,
    visualTransformation = if (secret) PasswordVisualTransformation() else VisualTransformation.None,
    keyboardOptions = if (secret) KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, KeyboardType.Password)
    else KeyboardOptions(capitals, autoCorrectEnabled = capitals != KeyboardCapitalization.None, keyboard),
    isError = maximum != null && value.length > maximum,
    supportingText = maximum?.let { { Text("%,d of %,d characters".format(value.length, it)) } },
)
@Composable fun <T> Choice(label: String, options: List<T>, selected: T?, name: (T) -> String, enabled: Boolean = true, onSelect: (T) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth()) {
        OutlinedButton({ open = true }, Modifier.fillMaxWidth().heightIn(min = 56.dp), enabled && options.isNotEmpty(), RoundedCornerShape(8.dp)) {
            Text(if (selected == null) label else "$label: ${name(selected)}", Modifier.weight(1f)); Text("▾")
        }
        DropdownMenu(open, { open = false }) { options.forEach { option -> DropdownMenuItem({ Text(name(option)) }, { open = false; onSelect(option) }) } }
    }
}
@Composable fun Check(text: String, checked: Boolean, onChange: (Boolean) -> Unit) = Row(
    Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(checked, role = Role.Checkbox, onValueChange = onChange), Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
) { Checkbox(checked, null); Text(text) }
@Composable fun Fold(title: String, content: @Composable ColumnScope.() -> Unit) {
    var open by remember { mutableStateOf(false) }
    Quiet(if (open) "$title ▴" else "$title ▾") { open = !open }
    if (open) Column(verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
}
@Composable fun Confirm(title: String, text: String, action: String, onDismiss: () -> Unit, onConfirm: () -> Unit) = AlertDialog(
    onDismiss, { TextButton({ onDismiss(); onConfirm() }) { Text(action) } }, dismissButton = { TextButton(onDismiss) { Text("Cancel") } },
    title = { Text(title) }, text = { Text(text) },
)
@Composable fun BrandLogo() = Image(
    painterResource(R.drawable.brand_logo), "VergeCommon",
    Modifier.width(220.dp).height(64.dp).clip(RoundedCornerShape(8.dp)), contentScale = ContentScale.Crop,
)
fun day(milliseconds: Double): String = DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(milliseconds.toLong()))
fun moment(milliseconds: Double): String = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(milliseconds.toLong()))
