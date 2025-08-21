# QuickCall — 1:1 WebRTC Rooms on GitHub Pages

A minimal Zoom‑style demo that lets you create a room on your laptop, then join from your phone using a room code or share link. Deployed as a static site (GitHub Pages) and uses **Firebase Firestore** for signaling (no custom server needed).

> ⚠️ This demo uses only a public **STUN** server. It works on most home/cellular networks. For corporate/strict NATs you may need a **TURN** service (paid or self‑hosted) to relay media.

---

## What you’ll build

- A static website with two videos (local/remote).
- “Create Room” to generate a **6‑digit code** and a **share link** (`?room=CODE`).
- “Join Room” to enter the code or open the link.
- Audio/video toggles and Hang Up.
- Firestore stores offers/answers and ICE candidates during the call, then cleans up when you hang up.

---

## 0) Prereqs

- A Google account.
- GitHub account with **GitHub Pages** enabled.
- Chrome/Edge/Safari/Firefox on both devices.
- Headphones recommended (to avoid echo).

---

## 1) Create a Firebase project

1. Go to the Firebase Console → **Add project** → pick a name.
2. In **Build → Firestore Database**, click **Create database** → **Start in test mode** (for quick demos).
3. In **Project settings → Your apps**, choose **Web** and register an app. Copy the Firebase config object.
4. (Optional) In **Rules**, for testing you can allow open reads/writes:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /{document=**} {
         allow read, write: if true;
       }
     }
   }
   ```

> For production, lock these rules down.

---

## 2) Download this starter and paste your config

- Open `script.js` and replace the placeholder `firebaseConfig` with your values:

```js
const firebaseConfig = {
  apiKey: "…",
  authDomain: "…",
  projectId: "…",
  storageBucket: "…",
  messagingSenderId: "…",
  appId: "…"
};
```

---

## 3) Run locally (optional)

Just open `index.html` in your browser using a local web server (so modules load correctly). Easiest:

- **VS Code**: Install the “Live Server” extension → Right‑click `index.html` → **Open with Live Server**.
- Or Python: `python -m http.server 8080` and open http://localhost:8080

Grant camera/mic permissions when prompted.

---

## 4) Deploy to GitHub Pages

1. Create a new GitHub repo (e.g., `webrtc-quickcall`).
2. Add/commit the files (`index.html`, `style.css`, `script.js`, `README.md`).
3. Push to `main`.
4. In **Settings → Pages**:
   - **Source**: “Deploy from a branch”
   - **Branch**: `main` / `/ (root)` → **Save**
5. Visit the published URL: `https://YOUR_GH_USERNAME.github.io/webrtc-quickcall/`

> Tip: If you deploy under a subpath, the app automatically uses the correct base when generating share links.

---

## 5) Make a call (laptop ↔ phone)

1. Open the site on your **laptop**.
2. Click **Create Room** → Allow camera/mic.
3. A **Room Code** and **Share Link** appear.
4. On your **phone**, open the **Share Link** (or paste the 6‑digit code, then **Join Room**).
5. Allow camera/mic on the phone.
6. You should now see and hear each other. If you only see one side, wait a second or toggle camera/mic once.

**Tip:** Use headphones on one device to avoid feedback.

---

## 6) How it works (short version)

- **PeerConnection**: `RTCPeerConnection` connects the two browsers peer‑to‑peer.
- **Signaling**: We store the **offer**, **answer**, and **ICE candidates** in Firestore under `rooms/{ROOM_ID}` with two subcollections: `callerCandidates` and `calleeCandidates`.
- **STUN**: We pass Google STUN URLs so each peer discovers its public address.
- **Cleanup**: When you hang up, we delete the room doc and candidates for this demo.

**Room data layout:**

```
rooms/{roomId}
  offer: { type, sdp }
  answer: { type, sdp }
  createdAt: <serverTimestamp>

rooms/{roomId}/callerCandidates/{autoId}  -> ICE JSON
rooms/{roomId}/calleeCandidates/{autoId}  -> ICE JSON
```

---

## 7) Optional: Add TURN for tougher networks

- Add an additional `iceServers` entry with your TURN credentials:

```js
const pcConfig = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302"] },
    { urls: "turn:YOUR_TURN_HOST:3478", username: "USER", credential: "PASS" }
  ]
};
```

You can rent a TURN service or run **coturn** yourself (e.g., on a small VPS).

---

## 8) Troubleshooting

- **Blank camera**: Ensure no other app is using the camera; try toggling Camera On/Off.
- **No audio**: Unmute the mic on at least one device; check system permissions.
- **Won’t connect**: Corporate networks may block P2P; try mobile data or add TURN.
- **iOS Safari**: Videos need `playsinline` (already set) and may need a tap to begin.
- **HTTPS**: Required on real devices for `getUserMedia`—GitHub Pages is HTTPS by default.

---

## License

MIT
