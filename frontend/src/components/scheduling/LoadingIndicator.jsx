export default function LoadingIndicator({ message = 'Loading...' }) {
  return <div className="mm-page-state mm-loading-state" role="status">
    <span className="mm-spinner" aria-hidden="true" />
    <p>{message}</p>
  </div>;
}
