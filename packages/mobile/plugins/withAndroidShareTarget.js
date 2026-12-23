const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  createRunOncePlugin
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const ACTIVITY_NAME = '.ShareReceiverActivity';
const SOURCE_FILE = 'ShareReceiverActivity.kt';

const attribute = (name, value) => ({ $: { [`android:${name}`]: value } });

/**
 * Lets other apps share text and links to HamFlow.
 * ShareReceiverActivity turns the shared text into a hamflow://quick-add link.
 */
function withAndroidShareTarget(config) {
  config = withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    const activities = (application.activity ??= []);

    if (!activities.some((activity) => activity.$['android:name'] === ACTIVITY_NAME)) {
      activities.push({
        $: {
          'android:name': ACTIVITY_NAME,
          'android:label': '@string/app_name',
          'android:theme': '@android:style/Theme.NoDisplay',
          'android:excludeFromRecents': 'true',
          'android:taskAffinity': '',
          'android:exported': 'true'
        },
        'intent-filter': [
          {
            action: [attribute('name', 'android.intent.action.SEND')],
            category: [attribute('name', 'android.intent.category.DEFAULT')],
            data: [attribute('mimeType', 'text/plain'), attribute('mimeType', 'text/*')]
          }
        ]
      });
    }

    return config;
  });

  return withDangerousMod(config, [
    'android',
    (config) => {
      const { projectRoot, platformProjectRoot } = config.modRequest;
      const packageDir = path.join(
        platformProjectRoot,
        'app/src/main/java',
        ...config.android.package.split('.')
      );

      fs.mkdirSync(packageDir, { recursive: true });
      fs.copyFileSync(
        path.join(projectRoot, 'android-share', SOURCE_FILE),
        path.join(packageDir, SOURCE_FILE)
      );
      return config;
    }
  ]);
}

module.exports = createRunOncePlugin(withAndroidShareTarget, 'withAndroidShareTarget', '1.1.0');
