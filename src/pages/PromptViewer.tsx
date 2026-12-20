import { useState } from 'react'
import prompt from '../../docs/starter-pack/AreyWaah_Master_Development_Prompt.txt?raw'

export function PromptViewer() {
  const [status, setStatus] = useState('')
  async function copy() {
    try { await navigator.clipboard.writeText(prompt); setStatus('Prompt copied.') }
    catch { setStatus('Copy is unavailable. Select the text below to copy it.') }
  }
  return <div className="content-wrap">
    <div className="page-heading"><h1>Master development prompt</h1>
      <p>Local developer reference from the starter pack.</p></div>
    <button className="button button-primary" onClick={() => void copy()}>Copy prompt</button>
    {status && <p role="status">{status}</p>}
    <pre className="prompt-viewer" tabIndex={0}>{prompt}</pre>
  </div>
}
