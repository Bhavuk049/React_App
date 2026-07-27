import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Provider } from 'react-redux'
import { Toaster } from 'react-hot-toast'
import './index.css'
import App from './App.jsx'
import { store } from './store/store.js'
import { AuthBootstrap } from './store/AuthBootstrap.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <AuthBootstrap>
          <Toaster position="top-center" />
          <App />
        </AuthBootstrap>
      </BrowserRouter>
    </Provider>
  </StrictMode>,
)
