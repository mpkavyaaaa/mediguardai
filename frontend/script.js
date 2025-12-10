const API_BASE = "http://127.0.0.1:8000";

/* ---- simple auth gate ---- */
const profileRaw = localStorage.getItem("medguardian_profile");
if (!profileRaw) {
  window.location.href = "login.html";
}
const profile = JSON.parse(profileRaw || "{}");

const medListEl = document.getElementById("med-list");
const historyListEl = document.getElementById("history-list");
const serverStatusEl = document.getElementById("server-status");
const currentTimeEl = document.getElementById("current-time");
const yearEl = document.getElementById("year");

const addMedForm = document.getElementById("add-med-form");
const verifySelect = document.getElementById("verify-med-select");
const verifyResultEl = document.getElementById("verify-result");
const startCameraBtn = document.getElementById("start-camera");
const captureAndVerifyBtn = document.getElementById("capture-and-verify");
const videoEl = document.getElementById("camera-stream");
const canvasEl = document.getElementById("capture-canvas");

const reminderToast = document.getElementById("reminder-toast");
const toastTitle = document.getElementById("toast-title");
const toastBody = document.getElementById("toast-body");
const toastClose = document.getElementById("toast-close");
const reminderSound = document.getElementById("reminder-sound");
const toggleThemeBtn = document.getElementById("toggle-theme");

const alertModal = document.getElementById("family-alert-modal");
const alertPatientEl = document.getElementById("alert-patient");
const alertMedicineEl = document.getElementById("alert-medicine");
const alertScoreEl = document.getElementById("alert-score");
const alertFamilyEl = document.getElementById("alert-family");
const alertEmailLink = document.getElementById("alert-email-link");
const alertDismissBtn = document.getElementById("alert-dismiss");

let medicines = [];
let historyItems = [];
let notifiedToday = {};
let mediaStream = null;

yearEl.textContent = new Date().getFullYear().toString();

/* ---------- helpers ---------- */

function formatTime(date) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDateTime(dateString) {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleString([], {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "short"
  });
}

/* ---------- server + data ---------- */

async function checkServerHealth() {
  try {
    const res = await fetch(`${API_BASE}/api/health`);
    if (!res.ok) throw new Error("Bad status");
    const data = await res.json();
    serverStatusEl.textContent = data.backend ? `Online (${data.backend})` : "Online";
    serverStatusEl.style.color = "#4ade80";
  } catch (err) {
    serverStatusEl.textContent = "Offline";
    serverStatusEl.style.color = "#fb7185";
  }
}

async function loadMedicines() {
  try {
    const res = await fetch(`${API_BASE}/api/medicines`);
    medicines = await res.json();
    renderMedicines();
    populateVerifySelect();
  } catch (err) {
    console.error("Failed to load medicines", err);
  }
}

async function loadHistory() {
  try {
    const res = await fetch(`${API_BASE}/api/history`);
    historyItems = await res.json();
    renderHistory();
  } catch (err) {
    console.error("Failed to load history", err);
  }
}

/* ---------- rendering ---------- */

function renderMedicines() {
  medListEl.innerHTML = "";
  if (!medicines || medicines.length === 0) {
    medListEl.classList.add("empty");
    medListEl.innerHTML = `<li class="empty-state">
      No medicines added yet. Add one from the panel on the right.
    </li>`;
    return;
  }
  medListEl.classList.remove("empty");

  const now = new Date();
  const currentHM = now.toTimeString().slice(0, 5);

  medicines
    .slice()
    .sort((a, b) => a.time.localeCompare(b.time))
    .forEach((med) => {
      const li = document.createElement("li");
      li.className = "med-item";

      const main = document.createElement("div");
      main.className = "med-main";

      const nameEl = document.createElement("div");
      nameEl.className = "med-name";
      nameEl.textContent = med.name;

      const timeEl = document.createElement("div");
      timeEl.className = "med-time";
      timeEl.textContent = `Time: ${med.time}`;

      const instructionEl = document.createElement("div");
      instructionEl.className = "med-instruction";
      instructionEl.textContent = med.instructions || "No spoken instructions added.";

      main.appendChild(nameEl);
      main.appendChild(timeEl);
      main.appendChild(instructionEl);

      const actions = document.createElement("div");
      actions.className = "med-actions";

      const statusChip = document.createElement("div");
      statusChip.className = "status-chip";
      if (med.time === currentHM) {
        statusChip.textContent = "Due now";
        statusChip.classList.add("due");
      } else if (med.time > currentHM) {
        statusChip.textContent = "Upcoming";
        statusChip.classList.add("future");
      } else {
        statusChip.textContent = "Earlier today";
      }

      const verifyBtn = document.createElement("button");
      verifyBtn.className = "ghost-button small med-verify-btn";
      verifyBtn.textContent = "Verify with camera";
      verifyBtn.addEventListener("click", () => {
        selectMedicineForVerification(med.id);
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.className = "med-delete";
      deleteBtn.textContent = "Remove";
      deleteBtn.addEventListener("click", () => {
        if (confirm(`Delete ${med.name} and its history?`)) {
          deleteMedicine(med.id);
        }
      });

      actions.appendChild(statusChip);
      actions.appendChild(verifyBtn);
      actions.appendChild(deleteBtn);

      li.appendChild(main);
      li.appendChild(actions);
      medListEl.appendChild(li);
    });
}

function renderHistory() {
  historyListEl.innerHTML = "";
  if (!historyItems || historyItems.length === 0) {
    historyListEl.classList.add("empty");
    historyListEl.innerHTML = `<div class="empty-state">
      No verifications yet. Use the camera to verify a medicine.
    </div>`;
    return;
  }
  historyListEl.classList.remove("empty");

  historyItems.forEach((item) => {
    const wrapper = document.createElement("div");
    wrapper.className = "history-item";

    const main = document.createElement("div");
    main.className = "history-main";

    const nameEl = document.createElement("div");
    nameEl.className = "history-name";
    nameEl.textContent = item.medicine_name;

    const timeEl = document.createElement("div");
    timeEl.className = "history-time";
    timeEl.textContent = formatDateTime(item.taken_at);

    main.appendChild(nameEl);
    main.appendChild(timeEl);

    const status = document.createElement("div");
    status.className = "history-status";
    if (item.is_correct) {
      status.textContent = "Correct medicine";
      status.classList.add("correct");
    } else {
      status.textContent = "Wrong medicine";
      status.classList.add("wrong");
    }

    wrapper.appendChild(main);
    wrapper.appendChild(status);
    historyListEl.appendChild(wrapper);
  });
}

function populateVerifySelect() {
  verifySelect.innerHTML = "";

  if (!medicines || medicines.length === 0) {
    verifySelect.innerHTML = `<option value="">No medicines yet</option>`;
    captureAndVerifyBtn.disabled = true;
    return;
  }

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select medicine…";
  placeholder.disabled = true;
  placeholder.selected = true;
  verifySelect.appendChild(placeholder);

  medicines
    .slice()
    .sort((a, b) => a.time.localeCompare(b.time))
    .forEach((med) => {
      const opt = document.createElement("option");
      opt.value = med.id;
      opt.textContent = `${med.name} (${med.time})`;
      verifySelect.appendChild(opt);
    });

  captureAndVerifyBtn.disabled = false;
}

/* ---------- selection helper ---------- */

function selectMedicineForVerification(id) {
  verifySelect.value = String(id);
  captureAndVerifyBtn.disabled = false;

  const cameraCard = document.querySelector(".camera-card");
  cameraCard?.scrollIntoView({ behavior: "smooth", block: "start" });

  verifySelect.classList.add("select-pulse");
  setTimeout(() => verifySelect.classList.remove("select-pulse"), 500);
}

/* ---------- CRUD ---------- */

async function deleteMedicine(id) {
  try {
    const res = await fetch(`${API_BASE}/api/medicines/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Failed");
    await loadMedicines();
    await loadHistory();
  } catch (err) {
    alert("Failed to delete medicine. Check if the backend is running.");
  }
}

/* ---------- add medicine ---------- */

addMedForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const formData = new FormData(addMedForm);

  try {
    const res = await fetch(`${API_BASE}/api/medicines`, {
      method: "POST",
      body: formData
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Failed to add medicine");
    }
    addMedForm.reset();
    await loadMedicines();
    speakText("Medicine saved successfully.");
  } catch (err) {
    alert(err.message || "Could not add medicine.");
  }
});

/* ---------- camera + verification ---------- */

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    alert("Camera not supported on this browser.");
    return;
  }
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({ video: true });
    videoEl.srcObject = mediaStream;
    videoEl.style.display = "block";
    startCameraBtn.style.display = "none";
  } catch (err) {
    alert("Could not access camera. Please allow camera permissions.");
  }
}

startCameraBtn.addEventListener("click", startCamera);

captureAndVerifyBtn.addEventListener("click", async () => {
  const medId = verifySelect.value;
  if (!medId) {
    alert("Please select a medicine first.");
    return;
  }
  if (!mediaStream) {
    alert("Please enable the camera first.");
    return;
  }

  const trackSettings = mediaStream.getVideoTracks()[0].getSettings();
  const width = trackSettings.width || 640;
  const height = trackSettings.height || 480;

  canvasEl.width = width;
  canvasEl.height = height;
  const ctx = canvasEl.getContext("2d");
  ctx.drawImage(videoEl, 0, 0, width, height);

  canvasEl.toBlob(async (blob) => {
    if (!blob) {
      alert("Failed to capture image.");
      return;
    }
    const formData = new FormData();
    formData.append("image", blob, "capture.jpg");

    verifyResultEl.className = "verify-result";
    verifyResultEl.textContent = "Checking...";

    try {
      const res = await fetch(`${API_BASE}/api/medicines/${medId}/verify`, {
        method: "POST",
        body: formData
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Verification failed");
      }
      const data = await res.json();
      const scorePercent = (data.score * 100).toFixed(1);

      verifyResultEl.innerHTML = "";
      verifyResultEl.classList.remove("success", "error", "empty");

      if (data.match) {
        verifyResultEl.classList.add("success");
        verifyResultEl.innerHTML = `
          <div>
            <div class="verify-title">✔ Correct medicine</div>
            <div class="verify-text">
              This looks like <strong>${data.medicine.name}</strong>.
              <span class="verify-score">Match score: ${scorePercent}%</span>
            </div>
          </div>
        `;
        const msg =
          data.medicine.instructions?.trim().length > 0
            ? `This is ${data.medicine.name}. ${data.medicine.instructions}`
            : `This is ${data.medicine.name}.`;
        speakText(msg);
      } else {
        verifyResultEl.classList.add("error");
        verifyResultEl.innerHTML = `
          <div>
            <div class="verify-title">✖ Warning</div>
            <div class="verify-text">
              This does <strong>not</strong> look like <strong>${data.medicine.name}</strong>.
              <span class="verify-score">Match score: ${scorePercent}%</span>
              Please double check before taking.
            </div>
          </div>
        `;
        speakText(
          `Warning. This does not look like ${data.medicine.name}. Please double check before taking.`
        );
        triggerFamilyAlert(profile, data, scorePercent);
      }
      await loadHistory();
    } catch (err) {
      verifyResultEl.classList.add("error");
      verifyResultEl.textContent = err.message || "Verification failed.";
    }
  }, "image/jpeg");
});

/* ---------- speech + reminders ---------- */

function speakText(text) {
  if (!("speechSynthesis" in window)) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.rate = 1;
  window.speechSynthesis.speak(utterance);
}

function showReminderToast(title, bodyText) {
  toastTitle.textContent = title;
  toastBody.textContent = bodyText;
  reminderToast.classList.remove("hidden");
  reminderSound && reminderSound.play().catch(() => {});
}

toastClose.addEventListener("click", () => {
  reminderToast.classList.add("hidden");
});

function checkReminders() {
  const now = new Date();
  currentTimeEl.textContent = formatTime(now);
  const todayKey = now.toISOString().slice(0, 10);

  medicines.forEach((med) => {
    const key = `${todayKey}-${med.id}-${med.time}`;
    if (notifiedToday[key]) return;

    const currentHM = now.toTimeString().slice(0, 5);
    if (currentHM === med.time) {
      notifiedToday[key] = true;
      const title = `Time for ${med.name}`;
      const body =
        med.instructions && med.instructions.trim().length > 0
          ? med.instructions
          : `Please take your medicine ${med.name} now.`;

      showReminderToast(title, body);
      speakText(`${title}. ${body}`);

      if ("Notification" in window) {
        if (Notification.permission === "granted") {
          new Notification(title, { body });
        } else if (Notification.permission !== "denied") {
          Notification.requestPermission();
        }
      }
    }
  });
}

/* ---------- family alert helpers ---------- */

function triggerFamilyAlert(profile, verifyData, scorePercent) {
  if (!alertModal) return;

  const patientName = profile.patientName || "Patient";
  const famName = profile.familyName || "(not set)";
  const famEmail = profile.familyEmail || "";
  const famPhone = profile.familyPhone || "";

  alertPatientEl.textContent = patientName;
  alertMedicineEl.textContent = verifyData.medicine.name;
  alertScoreEl.textContent = `${scorePercent}%`;
  alertFamilyEl.textContent =
    famEmail || famPhone
      ? `${famName || ""}${famName && (famEmail || famPhone) ? " • " : ""}${
          famEmail ? famEmail : ""
        }${famEmail && famPhone ? " • " : ""}${famPhone ? famPhone : ""}`
      : "No family contact configured";

  if (famEmail) {
    const subject = encodeURIComponent("MedGuardian Alert: Possible wrong medicine");
    const body = encodeURIComponent(
      `MedGuardian detected that the pill shown does NOT match the saved reference.\n\n` +
        `Patient: ${patientName}\n` +
        `Medicine selected: ${verifyData.medicine.name}\n` +
        `Match score: ${scorePercent}%\n` +
        `Time: ${new Date().toLocaleString()}\n\n` +
        `Please check on the patient and confirm they have the right medicine.`
    );
    alertEmailLink.href = `mailto:${famEmail}?subject=${subject}&body=${body}`;
    alertEmailLink.style.display = "inline-flex";
  } else {
    alertEmailLink.style.display = "none";
  }

  alertModal.classList.remove("hidden");
}

alertDismissBtn?.addEventListener("click", () => {
  alertModal.classList.add("hidden");
});

/* ---------- theme + init ---------- */

toggleThemeBtn.addEventListener("click", () => {
  document.body.classList.toggle("light");
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    checkReminders();
  }
});

async function init() {
  await checkServerHealth();
  await loadMedicines();
  await loadHistory();
  checkReminders();
  setInterval(checkReminders, 30000);
}

window.addEventListener("load", init);
