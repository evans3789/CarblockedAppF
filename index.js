/**
 * @format
 */

import {AppRegistry} from 'react-native';
import messaging from '@react-native-firebase/messaging';
import notifee, {AndroidImportance} from '@notifee/react-native';
import App from './App';
import {name as appName} from './app.json';

messaging().setBackgroundMessageHandler(async remoteMessage => {
  await notifee.createChannel({
    id: 'alerts',
    name: 'Blocking alerts',
    importance: AndroidImportance.HIGH,
  });

  await notifee.displayNotification({
    title: remoteMessage.notification?.title ?? 'Car blocked alert',
    body:
      remoteMessage.notification?.body ??
      remoteMessage.data?.message ??
      'Someone reported that your car is blocking access.',
    android: {
      channelId: 'alerts',
      smallIcon: 'ic_launcher',
      pressAction: {id: 'default'},
      importance: AndroidImportance.HIGH,
    },
  });
});

AppRegistry.registerComponent(appName, () => App);
