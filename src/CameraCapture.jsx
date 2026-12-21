import { useEffect, useMemo, useRef, useState } from "react";

export default function CameraCapture({ label, required = false, file, onChange }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [stream, setStream] = useState(null);
  const [error, setError] = useState("");
  const previewUrl = useMemo(() => file ? URL.createObjectURL(file) : "", [file]);

  useEffect(() => {
    const video = videoRef.current;
    if (video && stream) video.srcObject = stream;
    return () => { if (video) video.srcObject = null; };
  }, [stream]);

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
  };

  useEffect(() => () => streamRef.current?.getTracks().forEach((track) => track.stop()), []);

  const openCamera = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera access needs a secure browser context. Open CivicQuest on localhost or HTTPS.");
      return;
    }
    try {
      const cameraStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
      });
      streamRef.current = cameraStream;
      setStream(cameraStream);
    } catch (cameraError) {
      setError(cameraError.name === "NotAllowedError"
        ? "Allow camera access in your browser to take this photo."
        : cameraError.name === "NotFoundError"
          ? "No camera was found on this device."
          : "Could not open the camera. Check that another app is not using it, then try again.");
    }
  };

  const capture = () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video?.videoHeight) {
      setError("Camera is still starting. Wait a moment and try again.");
      return;
    }
    const scale = Math.min(1, 1600 / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setError("Could not capture this photo. Please try again.");
        return;
      }
      onChange(new File([blob], `civicquest-${Date.now()}.jpg`, { type: "image/jpeg" }));
      stopCamera();
    }, "image/jpeg", 0.84);
  };

  return <section className="camera-capture">
    <div className="camera-capture-heading"><label>{label}{required ? " · required" : " · optional"}</label>{!stream && <button type="button" onClick={openCamera}>{file ? "Retake with camera" : "Open in-app camera"}</button>}</div>
    {stream && <div className="camera-live"><video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview"/><div><button type="button" onClick={capture}>Capture photo</button><button type="button" className="camera-secondary" onClick={stopCamera}>Cancel</button></div></div>}
    {file && previewUrl && <div className="camera-photo-preview"><img src={previewUrl} alt="Captured CivicQuest evidence preview"/><div><strong>Captured in CivicQuest</strong><button type="button" className="camera-secondary" onClick={() => onChange(null)}>Retake photo</button></div></div>}
    {error && <p className="camera-error" role="alert">{error}</p>}
  </section>;
}
