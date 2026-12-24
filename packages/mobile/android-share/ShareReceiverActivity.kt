package net.ham_san.flow.android

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

class ShareReceiverActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty()
        val title = intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT)?.toString().orEmpty()

        if (intent.action == Intent.ACTION_SEND && (text.isNotBlank() || title.isNotBlank())) {
            val quickAdd = Uri.Builder()
                .scheme("hamflow")
                .authority("quick-add")
                .appendQueryParameter("text", text)
                .appendQueryParameter("title", title)
                .build()

            startActivity(
                Intent(Intent.ACTION_VIEW, quickAdd)
                    .setPackage(packageName)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        }

        finish()
    }
}
