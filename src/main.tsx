import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { ClerkProvider } from "@clerk/clerk-react";

import "./index.css";
import App from "./App.tsx";
import { ToasterProvider } from "./provider/toast-provider.tsx";

// Import your Publishable Key
const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

const root = createRoot(document.getElementById("root")!);

if (!PUBLISHABLE_KEY || PUBLISHABLE_KEY.includes("placeholder")) {
  root.render(
    <div style={{ 
      display: 'flex', 
      justifyContent: 'center', 
      alignItems: 'center', 
      height: '100vh',
      flexDirection: 'column',
      padding: '20px',
      fontFamily: 'system-ui, sans-serif'
    }}>
      <h1 style={{ color: '#ef4444', marginBottom: '16px' }}>Configuration Error</h1>
      <p style={{ color: '#64748b', marginBottom: '8px', textAlign: 'center', maxWidth: '600px' }}>
        Missing or invalid Clerk Publishable Key. Please set <code style={{ background: '#f1f5f9', padding: '2px 6px', borderRadius: '4px' }}>VITE_CLERK_PUBLISHABLE_KEY</code> in your <code style={{ background: '#f1f5f9', padding: '2px 6px', borderRadius: '4px' }}>.env</code> file.
      </p>
      <p style={{ color: '#64748b', marginTop: '16px', fontSize: '14px', textAlign: 'center' }}>
        The .env file has been created with placeholder values. Please update it with your actual API keys.
      </p>
    </div>
  );
} else {
  root.render(
    <StrictMode>
      <ClerkProvider 
        publishableKey={PUBLISHABLE_KEY} 
        afterSignOutUrl="/"
        signInUrl="/signin"
        signUpUrl="/signup"
      >
        <App />
        <ToasterProvider />
      </ClerkProvider>
    </StrictMode>
  );
}
