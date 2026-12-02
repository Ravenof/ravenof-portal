package app.ravenof.game;

import android.os.Bundle;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.Window;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

/**
 * Ravenof – pilno ekrano (immersive sticky) režimas.
 * Paslepia status bar ir Android navigacijos mygtukus; brūkštelėjus nuo krašto
 * juostos parodomos laikinai ir vėl pasislepia. Webview užima visą ekraną
 * (be paraščių po sistemos juostomis).
 */
public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyImmersive();
    }

    @Override
    public void onResume() {
        super.onResume();
        applyImmersive();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersive();
    }

    /**
     * Valdiklis (gamepad): žaidimas mygtukus skaito per Gamepad API. Jei mygtuko niekas „nesuvalgo",
     * Android sugeneruoja ATSARGINĮ klavišą (B -> BACK, A -> DPAD_CENTER) – tada B papildomai
     * grįžtų atgal / uždarytų programą, o A spaustų elementą antrą kartą. Tokius atsarginius
     * įvykius iš valdiklio sustabdom; tikras sistemos „Atgal" lieka veikti kaip anksčiau.
     */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        boolean handled = super.dispatchKeyEvent(event);
        boolean fallback = (event.getFlags() & KeyEvent.FLAG_FALLBACK) != 0;
        int src = event.getSource();
        boolean pad = (src & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
                || (src & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
        if (fallback && pad) return true;
        return handled;
    }

    private void applyImmersive() {
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(window, window.getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.hide(WindowInsetsCompat.Type.systemBars());
    }
}
