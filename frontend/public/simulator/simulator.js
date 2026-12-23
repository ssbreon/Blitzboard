/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
var canvas = document.querySelector("#unity-canvas");
var buildUrl = "Build";
var loaderUrl = buildUrl + "/simulator.loader.js";
var config = {
  dataUrl: buildUrl + "/simulator.data.gz",
  frameworkUrl: buildUrl + "/simulator.framework.js.gz",
  codeUrl: buildUrl + "/simulator.wasm.gz",
  streamingAssetsUrl: "StreamingAssets",
  companyName: "DefaultCompany",
  productName: "Blitzboard-Simulator",
  productVersion: "1.0",
};

var unityInstanceRef = null;
var pendingMessages = [];

// Translate same-origin browser messages into Unity bridge commands.
function dispatchToUnity(data) {
  if (!data || typeof data !== "object" || !unityInstanceRef) return;
  switch (data.type) {
    case "LoadPlay":
      unityInstanceRef.SendMessage(
        "SimulationBridge",
        "LoadPlay",
        JSON.stringify(data.payload || {})
      );
      break;
    case "PlaySimulation":
      unityInstanceRef.SendMessage("SimulationBridge", "PlaySimulation", "");
      break;
    case "PauseSimulation":
      unityInstanceRef.SendMessage("SimulationBridge", "PauseSimulation", "");
      break;
    case "ResetSimulation":
      unityInstanceRef.SendMessage("SimulationBridge", "ResetSimulation", "");
      break;
    case "SetPlaybackSpeed":
      unityInstanceRef.SendMessage("SimulationBridge", "SetPlaybackSpeed", String(data.speed || 1));
      break;
    case "SeekTimeline":
      unityInstanceRef.SendMessage("SimulationBridge", "SeekTimeline", String(data.time != null ? data.time : 0));
      break;
    case "RewindSimulation":
      unityInstanceRef.SendMessage("SimulationBridge", "RewindSimulation", String(data.seconds != null ? data.seconds : 2));
      break;
    case "SetMarkerLabelsVisible":
      unityInstanceRef.SendMessage("SimulationBridge", "SetMarkerLabelsVisible", data.visible === false ? "false" : "true");
      break;
  }
}

window.addEventListener("message", (event) => {
  // Ignore messages from outside this page's origin before they reach Unity.
  if (event.origin !== window.location.origin) return;
  const data = event.data;
  if (!data || typeof data !== "object") return;
  if (!unityInstanceRef) {
    // Preserve commands received during WebGL startup and replay them once ready.
    pendingMessages.push(data);
    return;
  }
  dispatchToUnity(data);
});

var script = document.createElement("script");
script.src = loaderUrl;
script.onload = () => {
  createUnityInstance(canvas, config, (progress) => {
    document.querySelector("#unity-progress-bar-full").style.width = (100 * progress) + "%";
  }).then((unityInstance) => {
    window.unityInstance = unityInstance;
    unityInstanceRef = unityInstance;
    while (pendingMessages.length > 0) {
      dispatchToUnity(pendingMessages.shift());
    }
    document.querySelector("#unity-loading-bar").style.display = "none";
    window.parent.postMessage({ type: "OnSimulatorReady", playId: "" }, window.location.origin);
  }).catch((message) => {
    alert(message);
  });
};
document.body.appendChild(script);
