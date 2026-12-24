export function timed(promise, ms, release) {
  let expired = false,
    timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      reject(new DOMException("Timed out", "TimeoutError"));
    }, ms);
  });
  return Promise.race([
    promise.then((value) => {
      if (expired) release?.(value);
      return value;
    }),
    timeout,
  ]).finally(() => clearTimeout(timer));
}
export function releaseStream(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}
export function cameraFailure(stage, error) {
  const help = {
    NotAllowedError: "Open Camera setup to check Chrome and macOS permissions.",
    NotFoundError: "Connect a camera and retry.",
    NotReadableError: "Close other camera apps and retry.",
    TimeoutError:
      stage === "Camera access"
        ? "Open Camera setup to check permission."
        : "Press Start camera to retry.",
  };
  return (
    stage +
    " — " +
    error.name +
    " · " +
    error.message +
    " " +
    (help[error.name] || "")
  );
}
