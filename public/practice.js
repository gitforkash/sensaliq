document.getElementById("save").onclick = () => {
  document.getElementById("result").textContent =
    `Saved: ${document.getElementById("fruit").value || "No fruit yet"} · ${document.getElementById("state").value}`;
};
