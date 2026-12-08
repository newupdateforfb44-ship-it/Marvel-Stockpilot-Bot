import StateMessage from '../components/StateMessage.jsx';

export default function ApiLab() {
  return (
    <div>
      <h1 className="page-title">API Lab</h1>
      <StateMessage
        title="API Lab coming next"
        message="Build, send, save and replay HTTP requests with SSRF-safe proxy."
      />
    </div>
  );
}
