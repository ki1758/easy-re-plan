package io.github.ki1758.easyreplan;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // 폰의 글자 크기 설정을 따르되 115%까지만 키워서 칸 밖으로 넘치지 않게 함
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebSettings ws = getBridge().getWebView().getSettings();
            if (ws.getTextZoom() > 115) ws.setTextZoom(115);
        }
    }
}
