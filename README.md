# ParkPing Native

ParkPing Native is a separate plain React Native CLI project built alongside a small Express and MongoDB API.

## Features

- login and signup
- signup requires at least one vehicle
- update profile details later
- add vehicles one at a time
- remove vehicles while keeping at least one on the account
- send blocking notifications with custom messages
- reveal the owner's public fallback phone after two failed delivery attempts

## Project Layout

- `App.tsx`: mobile app UI and flows
- `src/services/api.ts`: API client
- `server/src`: Express API with MongoDB models and routes

## Run The API

```bash
cd server
npm install
npm run start
```

## Run The Mobile App

```bash
npm install
npm run android
```

## Android APK Output

If the Android build succeeds, the debug APK should be written to:

`android/app/build/outputs/apk/debug/app-debug.apk`

## Important Note

The mobile app talks to `http://10.0.2.2:4000/api`, which is the Android emulator alias for your local machine.
