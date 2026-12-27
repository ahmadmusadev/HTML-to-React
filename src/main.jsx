import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './dark-mode.css'
import './styles/print.css'
import './styles/a4-print.css'
import App from './App.jsx'

const FONT_FAMILY = 'Alvi Nastaleeq'
const FONT_SHORTHAND = "1em 'Alvi Nastaleeq'"
const FONT_SAMPLE_TEXT = 'بسم اللہ'
const FONT_LOAD_TIMEOUT_MS = 8000
const LOADING_ELEMENT_ID = 'app-loading'
const PRINT_MESSAGE_ID = 'font-print-guard-message'
const PRINT_WAIT_MESSAGE = 'فونٹ ابھی لوڈ ہو رہا ہے۔ براہ کرم تھوڑی دیر بعد دوبارہ پرنٹ کریں۔'
const PRINT_FAILED_MESSAGE = 'فونٹ لوڈ نہیں ہو سکا، اس لیے پرنٹ دستیاب نہیں ہے۔'
const SYSTEM_FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif'

const normalizeFamily = (family) =>
  String(family || '')
    .replace(/^["']|["']$/g, '')
    .trim()
    .toLowerCase()

const isAlviLoadedInDocument = (doc) => {
  try {
    const fonts = doc?.fonts
    if (!fonts) return false
    for (const face of Array.from(fonts)) {
      if (normalizeFamily(face.family || face.familyName) === FONT_FAMILY.toLowerCase() && face.status === 'loaded') {
        return true
      }
    }
  } catch {
    // Treat inaccessible or unsupported font sets as not ready
  }
  return false
}

const isMainFontLoaded = () => isAlviLoadedInDocument(document)

const isDarkTheme = () =>
  document.documentElement?.getAttribute('data-theme') === 'dark'

const createMessageOverlay = (doc, message, dark) => {
  const overlay = doc.createElement('div')
  overlay.id = PRINT_MESSAGE_ID
  overlay.setAttribute('role', 'alert')
  overlay.setAttribute('dir', 'rtl')
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:2147483647',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'padding:24px',
    'background:rgba(15,23,42,0.55)',
    'direction:rtl'
  ].join(';')

  const card = doc.createElement('div')
  card.style.cssText = [
    'max-width:420px',
    'width:100%',
    'padding:22px 24px',
    'border-radius:10px',
    'box-shadow:0 10px 30px rgba(0,0,0,0.25)',
    'text-align:center',
    `font-family:${SYSTEM_FONT_STACK}`,
    'line-height:1.7',
    dark
      ? 'background:#141417;color:#f4f4f5;border:1px solid #3f3f46'
      : 'background:#ffffff;color:#0f172a;border:1px solid #cbd5e1'
  ].join(';')

  const text = doc.createElement('p')
  text.textContent = message
  text.style.cssText = 'margin:0 0 16px;font-size:16px;font-weight:600;line-height:1.8'

  const button = doc.createElement('button')
  button.type = 'button'
  button.textContent = 'بند کریں'
  button.style.cssText = [
    'padding:8px 20px',
    'border-radius:8px',
    'border:1px solid transparent',
    'cursor:pointer',
    'font-family:inherit',
    'font-size:15px',
    'font-weight:600',
    dark
      ? 'background:#f4f4f5;color:#09090b'
      : 'background:#0d3b66;color:#ffffff'
  ].join(';')
  button.addEventListener('click', () => overlay.remove())

  card.append(text, button)
  overlay.append(card)
  return overlay
}

const showMainPrintMessage = (message) => {
  try {
    document.getElementById(PRINT_MESSAGE_ID)?.remove()
    const overlay = createMessageOverlay(document, message, isDarkTheme())
    document.body.appendChild(overlay)
  } catch {
    // Ignore DOM errors while showing the Urdu notice
  }
}

const showPopupPrintMessage = (popup, message) => {
  try {
    const doc = popup.document
    if (!doc || !doc.body) return
    doc.getElementById?.(PRINT_MESSAGE_ID)?.remove()
    const overlay = createMessageOverlay(doc, message, false)
    doc.body.appendChild(overlay)
  } catch {
    // Ignore DOM errors while showing the Urdu notice
  }
}

const notifyFontNotReady = (popup) => {
  const message = fontLoadFailed ? PRINT_FAILED_MESSAGE : PRINT_WAIT_MESSAGE
  if (popup) {
    showPopupPrintMessage(popup, message)
  } else {
    showMainPrintMessage(message)
  }
}

let fontLoadFailed = false

// Guard every window.print path at startup. If the font is not ready yet, show
// an Urdu message instead of letting the browser print fallback text.
if (typeof window.print === 'function') {
  const nativePrint = window.print.bind(window)
  window.print = (...args) => {
    if (!isMainFontLoaded()) {
      notifyFontNotReady(null)
      return undefined
    }
    return nativePrint(...args)
  }
}

// Guard popup print windows opened from the app (for example the printable
// students list), which use their own printWindow.document.fonts.
if (typeof window.open === 'function') {
  const nativeOpen = window.open.bind(window)
  window.open = (...args) => {
    const popup = nativeOpen(...args)
    if (!popup) return popup
    try {
      const nativePopupPrint = typeof popup.print === 'function' ? popup.print.bind(popup) : null
      if (nativePopupPrint) {
        const guardedPrint = (...printArgs) => {
          if (!isAlviLoadedInDocument(popup.document)) {
            notifyFontNotReady(popup)
            return undefined
          }
          return nativePopupPrint(...printArgs)
        }
        let applied = false
        try {
          Object.defineProperty(popup, 'print', {
            value: guardedPrint,
            configurable: true,
            writable: true
          })
          applied = popup.print === guardedPrint
        } catch {
          applied = false
        }
        if (!applied) {
          try {
            popup.print = guardedPrint
            applied = popup.print === guardedPrint
          } catch {
            applied = false
          }
        }
        if (!applied) {
          return new Proxy(popup, {
            get(target, prop) {
              if (prop === 'print') return guardedPrint
              const value = Reflect.get(target, prop, target)
              return typeof value === 'function' ? value.bind(target) : value
            },
            set(target, prop, value) {
              try {
                target[prop] = value
                return true
              } catch {
                return false
              }
            }
          })
        }
      }
    } catch {
      // Fall through with the original popup window
    }
    return popup
  }
}

const root = createRoot(document.getElementById('root'))

let hasRendered = false
const renderApp = () => {
  if (hasRendered) return
  hasRendered = true
  document.getElementById(LOADING_ELEMENT_ID)?.remove()
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

// Start loading the embedded Urdu Nastaleeq font at startup. Never leave the
// app blank: render it after the font loads, on failure, or after 8 seconds.
let fontLoadPromise = null
try {
  fontLoadPromise = document.fonts?.load?.(FONT_SHORTHAND, FONT_SAMPLE_TEXT) ?? null
} catch {
  fontLoadFailed = true
  fontLoadPromise = null
}

const elapsedBeforeTimer =
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : 0
const timeoutId = window.setTimeout(
  renderApp,
  Math.max(0, FONT_LOAD_TIMEOUT_MS - elapsedBeforeTimer)
)

if (fontLoadPromise && typeof fontLoadPromise.then === 'function') {
  fontLoadPromise.then(
    (loadedFaces) => {
      if (!Array.isArray(loadedFaces) || loadedFaces.length === 0) {
        fontLoadFailed = true
      }
      window.clearTimeout(timeoutId)
      renderApp()
    },
    () => {
      fontLoadFailed = true
      window.clearTimeout(timeoutId)
      renderApp()
    }
  )
} else {
  if (!document.fonts?.load) fontLoadFailed = true
  window.clearTimeout(timeoutId)
  renderApp()
}
