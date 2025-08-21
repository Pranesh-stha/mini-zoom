// QuickCall — WebRTC + Firebase (Firestore) signaling
// Replace the firebaseConfig below with your project's details (Step 1 in README).

import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.2/firebase-app.js";
import {
  getFirestore, doc, setDoc, getDoc, updateDoc, onSnapshot,
  collection, addDoc, getDocs, deleteDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/9.22.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCQN3_U_KBf9I6tWpyi-RTwWhFVV-Oy4eI",
  authDomain: "mini-zoom-1421b.firebaseapp.com",
  projectId: "mini-zoom-1421b",
  storageBucket: "mini-zoom-1421b.firebasestorage.app",
  messagingSenderId: "340111214930",
  appId: "1:340111214930:web:27ce62239dd7f0328e928b",
  measurementId: "G-WP0S85GFSZ"
};

// --- Basic guards ---
if (!firebaseConfig || !firebaseConfig.projectId) {
  console.warn("⚠️ Firebase config missing. Open script.js and paste your config.");
}

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const createRoomBtn = document.getElementById("createRoomBtn");
const joinRoomBtn = document.getElementById("joinRoomBtn");
const roomCodeInput = document.getElementById("roomCode");
const roomLinkInput = document.getElementById("roomLink");
const copyLinkBtn = document.getElementById("copyLinkBtn");
const hangupBtn = document.getElementById("hangupBtn");
const toggleCamBtn = document.getElementById("toggleCamBtn");
const toggleMicBtn = document.getElementById("toggleMicBtn");
const cameraSelect = document.getElementById("cameraSelect");
const applyCamBtn = document.getElementById("applyCamBtn");


const localVideo = document.getElementById("localVideo");
const remoteVideo = document.getElementById("remoteVideo");

const pcConfig = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }
  ]
};

let pc;
let localStream;
let remoteStream;
let roomId = null;
let roomRef = null;
let unsubscribers = [];

async function ensureMedia() {
  if (localStream) return;

  // 1) Get a temporary stream so device labels become available
  const temp = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
  try {
    // 2) Pick a "laptop-ish" camera from the device list
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter(d => d.kind === "videoinput");

    // Heuristics for built-in cams: tweak list if needed
    const preferredMatch = /Integrated|Built[-\s]?in|FaceTime|HD\s*Webcam|Laptop/i;

    let chosen = videoInputs.find(d => preferredMatch.test(d.label));
    if (!chosen) {
      // Avoid common phone/webcam bridge apps
      const avoidMatch = /Continuity|iPhone|Android|DroidCam|EpocCam|OBS|Cam\s*Link/i;
      chosen = videoInputs.find(d => !avoidMatch.test(d.label));
    }
    if (!chosen) {
      // Fallback: first video input
      chosen = videoInputs[0];
    }

    // 3) Re-open stream specifically from the chosen camera
    const constraints = chosen
      ? { video: { deviceId: { exact: chosen.deviceId } }, audio: true }
      : { video: true, audio: true };

    // Stop the temporary tracks before opening the final stream
    temp.getTracks().forEach(t => t.stop());

    localStream = await navigator.mediaDevices.getUserMedia(constraints);
    localVideo.srcObject = localStream;
  } catch (e) {
    // If anything fails, keep using the temp stream so the app still works
    console.warn("Falling back to initial stream:", e);
    localStream = temp;
    localVideo.srcObject = localStream;
  }
}


function newPeerConnection() {
  pc = new RTCPeerConnection(pcConfig);
  remoteStream = new MediaStream();
  remoteVideo.srcObject = remoteStream;

  // Local tracks -> PC
  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

  // Remote track handler
  pc.ontrack = (event) => {
    event.streams[0].getTracks().forEach(track => remoteStream.addTrack(track));
  };

  // Diagnostics (optional)
  pc.onconnectionstatechange = () => console.log("PC state:", pc.connectionState);
}

function genRoomCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function setShareLink(id) {
  const url = new URL(window.location.href);
  url.searchParams.set("room", id);
  roomLinkInput.value = url.toString();
  roomCodeInput.value = id;
}

async function createRoom() {
  await ensureMedia();
  newPeerConnection();

  // Caller ICE candidates
  const roomIdLocal = genRoomCode();
  roomId = roomIdLocal;
  roomRef = doc(db, "rooms", roomId);
  const callerCandidates = collection(db, "rooms", roomId, "callerCandidates");
  pc.onicecandidate = async (event) => {
    if (event.candidate) {
      await addDoc(callerCandidates, event.candidate.toJSON());
    }
  };

  const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
  await pc.setLocalDescription(offer);

  await setDoc(roomRef, {
    createdAt: serverTimestamp(),
    offer: { type: offer.type, sdp: offer.sdp }
  });

  // Listen for callee answer
  const unsubRoom = onSnapshot(roomRef, async (snap) => {
    const data = snap.data();
    if (!pc.currentRemoteDescription && data?.answer) {
      await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
    }
  });
  unsubscribers.push(unsubRoom);

  // Listen for callee ICE candidates
  const calleeCandidates = collection(db, "rooms", roomId, "calleeCandidates");
  const unsubCallee = onSnapshot(calleeCandidates, (snapshot) => {
    snapshot.docChanges().forEach(change => {
      if (change.type === "added") {
        const candidate = new RTCIceCandidate(change.doc.data());
        pc.addIceCandidate(candidate);
      }
    });
  });
  unsubscribers.push(unsubCallee);

  setShareLink(roomId);
}

async function joinRoom(id) {
  await ensureMedia();
  newPeerConnection();

  roomId = id.trim();
  roomRef = doc(db, "rooms", roomId);
  const roomSnap = await getDoc(roomRef);
  if (!roomSnap.exists()) {
    alert("Room does not exist. Check the code/link.");
    return;
  }
  const roomData = roomSnap.data();
  const offer = roomData.offer;
  await pc.setRemoteDescription(new RTCSessionDescription(offer));

  // Callee ICE candidates
  const calleeCandidates = collection(db, "rooms", roomId, "calleeCandidates");
  pc.onicecandidate = async (event) => {
    if (event.candidate) {
      await addDoc(calleeCandidates, event.candidate.toJSON());
    }
  };

  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);

  await updateDoc(roomRef, { answer: { type: answer.type, sdp: answer.sdp } });

  // Listen for caller ICE candidates
  const callerCandidates = collection(db, "rooms", roomId, "callerCandidates");
  const unsubCaller = onSnapshot(callerCandidates, (snapshot) => {
    snapshot.docChanges().forEach(change => {
      if (change.type === "added") {
        const candidate = new RTCIceCandidate(change.doc.data());
        pc.addIceCandidate(candidate);
      }
    });
  });
  unsubscribers.push(unsubCaller);

  setShareLink(roomId);
}

async function hangUp() {
  try {
    unsubscribers.forEach(fn => fn && fn());
    unsubscribers = [];
  } catch {}

  try { pc && pc.close(); } catch {}
  try {
    localStream?.getTracks().forEach(t => t.stop());
  } catch {}

  // Cleanup Firestore for this simple demo
  if (roomId) {
    // Delete candidate subcollections then room doc
    const callerCol = collection(db, "rooms", roomId, "callerCandidates");
    const calleeCol = collection(db, "rooms", roomId, "calleeCandidates");
    for (const col of [callerCol, calleeCol]) {
      const snap = await getDocs(col);
      await Promise.all(snap.docs.map(d => deleteDoc(d.ref)));
    }
    await deleteDoc(roomRef);
  }

  roomId = null; roomRef = null;
  roomCodeInput.value = "";
  roomLinkInput.value = "";
  remoteVideo.srcObject = null;
  console.log("Call ended.");
}

function toggleTrack(kind) {
  if (!localStream) return;
  const tracks = kind === "video" ? localStream.getVideoTracks() : localStream.getAudioTracks();
  tracks.forEach(t => t.enabled = !t.enabled);
  return tracks[0]?.enabled;
}

// --- UI bindings ---
createRoomBtn.addEventListener("click", () => createRoom());
joinRoomBtn.addEventListener("click", () => {
  const id = roomCodeInput.value || new URL(location.href).searchParams.get("room") || "";
  if (id) joinRoom(id);
  else alert("Enter a room code or open a link with ?room=CODE");
});
copyLinkBtn.addEventListener("click", async () => {
  if (!roomLinkInput.value) return;
  try {
    await navigator.clipboard.writeText(roomLinkInput.value);
    copyLinkBtn.textContent = "Copied!";
    setTimeout(() => (copyLinkBtn.textContent = "Copy Link"), 900);
  } catch (e) {
    alert("Copy failed: " + e.message);
  }
});
hangupBtn.addEventListener("click", hangUp);
toggleCamBtn.addEventListener("click", () => {
  const on = toggleTrack("video");
  toggleCamBtn.textContent = on ? "Camera Off" : "Camera On";
});
toggleMicBtn.addEventListener("click", () => {
  const on = toggleTrack("audio");
  toggleMicBtn.textContent = on ? "Mic Mute" : "Mic Unmute";
});

// Auto-join via URL param ?room=XXXXXX
window.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(location.search);
  const id = params.get("room");
  if (id) {
    roomCodeInput.value = id;
    // Don't auto-join without user gesture (permissions); show link prefilled.
    setShareLink(id);
  }
});

async function populateCameras() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const cams = devices.filter(d => d.kind === "videoinput");
  cameraSelect.innerHTML = "";
  cams.forEach(d => {
    const opt = document.createElement("option");
    opt.value = d.deviceId;
    opt.textContent = d.label || `Camera ${cameraSelect.length + 1}`;
    cameraSelect.appendChild(opt);
  });
}

applyCamBtn?.addEventListener("click", async () => {
  if (!cameraSelect?.value) return;
  // Replace current video track with selected device
  const newStream = await navigator.mediaDevices.getUserMedia({
    video: { deviceId: { exact: cameraSelect.value } }, audio: true
  });
  // Swap sender track on the PeerConnection if present
  const newVideoTrack = newStream.getVideoTracks()[0];
  const sender = pc?.getSenders?.().find(s => s.track && s.track.kind === "video");
  if (sender && newVideoTrack) await sender.replaceTrack(newVideoTrack);

  // Update local stream & preview
  localStream?.getTracks().forEach(t => t.stop());
  localStream = newStream;
  localVideo.srcObject = localStream;
});

// Call this once after the initial permission:
navigator.mediaDevices.getUserMedia({ video: true, audio: true }).then(s => {
  s.getTracks().forEach(t => t.stop());
  populateCameras();
});

