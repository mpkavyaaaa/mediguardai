// Simple local login + profile setup (no backend auth for demo)

const existingProfile = localStorage.getItem("medguardian_profile");
if (existingProfile) {
  // already set up, go directly to app
  window.location.href = "index.html";
}

const form = document.getElementById("login-form");

form.addEventListener("submit", (e) => {
  e.preventDefault();

  const patientName = document.getElementById("patient-name").value.trim() || "Patient";
  const pin = document.getElementById("pin").value.trim();
  const familyName = document.getElementById("family-name").value.trim();
  const familyEmail = document.getElementById("family-email").value.trim();
  const familyPhone = document.getElementById("family-phone").value.trim();

  if (pin && pin.length < 4) {
    alert("PIN should be at least 4 digits (or leave it empty).");
    return;
  }

  const profile = {
    patientName,
    pin,
    familyName,
    familyEmail,
    familyPhone
  };

  localStorage.setItem("medguardian_profile", JSON.stringify(profile));
  localStorage.setItem("medguardian_logged_in_at", new Date().toISOString());

  window.location.href = "index.html";
});
