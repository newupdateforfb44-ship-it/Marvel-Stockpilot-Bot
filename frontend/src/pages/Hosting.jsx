import StateMessage from '../components/StateMessage.jsx';

export default function Hosting() {
  return (
    <div>
      <h1 className="page-title">Bot Hosting</h1>
      <StateMessage
        title="Hosting module coming next"
        message="Create, upload, edit and run your Telegram bots here."
      />
    </div>
  );
}
