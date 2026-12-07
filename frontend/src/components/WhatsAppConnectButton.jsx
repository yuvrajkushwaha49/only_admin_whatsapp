import React, { useState, useEffect, useRef } from 'react';
import api from '../services/api';

/**
 * WhatsAppConnectButton — Official Meta WhatsApp Embedded Signup Flow
 * Launches Facebook Login for Business with WhatsApp Configuration ID
 */
export default function WhatsAppConnectButton({
  onSuccess,
  onError,
  className = '',
  buttonText = 'Continue with Facebook',
  variant = 'blue'
}) {
  const [loading, setLoading] = useState(false);
  const [fbConfig, setFbConfig] = useState(null);
  const [fbSdkReady, setFbSdkReady] = useState(false);
  const sessionDataRef = useRef({});
  const sessionWaiterRef = useRef(null);
  const forceOAuthPopupRef = useRef(
    (() => {
      try {
        return sessionStorage.getItem('wa_prefer_full_oauth_popup') === '1';
      } catch (_) {
        return false;
      }
    })()
  );

  // 1. Fetch Meta App ID & Embedded Signup Config ID from backend
  useEffect(() => {
    async function loadConfig() {
      try {
        const res = await api.get('/whatsapp/accounts/connect/start');
        if (res.data?.success) {
          setFbConfig(res.data.data);
          loadFacebookSdk(res.data.data.appId, res.data.data.version);
        }
      } catch (err) {
        console.warn('[WhatsAppConnect] Failed to fetch connect configuration:', err);
      }
    }
    loadConfig();

    // 2. Setup Meta Embedded Signup Session Info & Popup OAuth Listener
    const handlePostMessage = (event) => {
      // Handle OAuth callback from popup window
      if (event.data?.type === 'FB_OAUTH_CODE' && event.data.code) {
        console.log('[MetaEmbeddedSignup] Received OAuth code from popup window:', event.data.code);
        handleCompleteSignup(event.data.code, {
          isFbSdk: false,
          redirectUri: `${window.location.origin}/whatsapp/callback`,
          state: event.data.state || null
        });
        return;
      }
      if (event.data?.type === 'FB_OAUTH_ERROR') {
        console.warn('[MetaEmbeddedSignup] Received OAuth error from popup window:', event.data.error);
        setLoading(false);
        if (onError) onError(event.data.error);
        return;
      }

      // Handle standard Meta Embedded Signup iframe postMessages (string or object, FINISH / FINISH_ONLY_WABA)
      let parsed = null;
      if (typeof event.data === 'string') {
        try {
          parsed = JSON.parse(event.data);
        } catch (e) {
          // Non-JSON postMessage, ignore
        }
      } else if (event.data && typeof event.data === 'object') {
        parsed = event.data;
      }

      if (parsed?.type === 'WA_EMBEDDED_SIGNUP') {
        console.log('[MetaEmbeddedSignup:PostMessage]', parsed);
        if (
          parsed.event === 'FINISH' ||
          parsed.event === 'FINISH_ONLY_WABA' ||
          parsed.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'
        ) {
          const { phone_number_id, waba_id, business_id, current_step } = parsed.data || {};
          sessionDataRef.current = {
            ...sessionDataRef.current,
            phoneNumberId: phone_number_id || sessionDataRef.current.phoneNumberId,
            wabaId: waba_id || sessionDataRef.current.wabaId,
            metaBusinessId: business_id || sessionDataRef.current.metaBusinessId,
            currentStep: current_step
          };
          if (sessionWaiterRef.current) {
            sessionWaiterRef.current();
            sessionWaiterRef.current = null;
          }
        } else if (parsed.event === 'CANCEL') {
          setLoading(false);
          if (sessionWaiterRef.current) {
            sessionWaiterRef.current();
            sessionWaiterRef.current = null;
          }
        }
      }
    };

    window.addEventListener('message', handlePostMessage);
    return () => window.removeEventListener('message', handlePostMessage);
  }, []);

  // Dynamically load official Facebook JavaScript SDK
  const loadFacebookSdk = (appId, version = 'v21.0') => {
    if (window.FB) {
      setFbSdkReady(true);
      return;
    }

    window.fbAsyncInit = function () {
      window.FB.init({
        appId: appId || '1504824461464867',
        cookie: true,
        xfbml: true,
        version: version || 'v21.0'
      });
      setFbSdkReady(true);
    };

    // Inject SDK script tag
    const scriptId = 'facebook-jssdk';
    if (!document.getElementById(scriptId)) {
      const js = document.createElement('script');
      js.id = scriptId;
      js.src = 'https://connect.facebook.net/en_US/sdk.js';
      js.async = true;
      js.defer = true;
      document.body.appendChild(js);
    }
  };

  // Launch official Meta Embedded Signup / Facebook Login
  const handleLaunchSignup = () => {
    setLoading(true);

    const appId = fbConfig?.appId || '1504824461464867';
    const configId = fbConfig?.configId;
    const hasConfig = fbConfig?.hasConfigId;
    const redirectUri = window.location.origin + '/whatsapp/callback';

    const isHttps = window.location.protocol === 'https:';
    sessionDataRef.current = {};

    // 1. If HTTPS and window.FB is initialized with Embedded Signup config_id (and not falling back after scope denial), use official FB.login
    if (isHttps && window.FB && hasConfig && !forceOAuthPopupRef.current) {
      window.FB.login(
        (response) => {
          if (response.authResponse?.code) {
            const completeWithSessionWait = async () => {
              // Meta's FB.login callback can fire slightly before WA_EMBEDDED_SIGNUP postMessage arrives
              if (!sessionDataRef.current?.wabaId) {
                await new Promise((resolve) => {
                  const timer = setTimeout(() => {
                    sessionWaiterRef.current = null;
                    resolve();
                  }, 1200);
                  sessionWaiterRef.current = () => {
                    clearTimeout(timer);
                    resolve();
                  };
                });
              }
              await handleCompleteSignup(response.authResponse.code, { isFbSdk: true });
            };
            completeWithSessionWait();
          } else {
            setLoading(false);
            if (response.status !== 'connected') {
              console.info('[MetaEmbeddedSignup] User cancelled Facebook Login.');
            }
          }
        },
        {
          config_id: configId,
          response_type: 'code',
          override_default_response_type: true,
          extras: {
            setup: fbConfig?.businessId ? { business: { id: fbConfig.businessId } } : {},
            sessionInfoVersion: '3'
          }
        }
      );
    } else {
      // 2. Direct Popup Window: Works everywhere including http://localhost and grants full WhatsApp scopes directly
      const extrasPayload = {
        sessionInfoVersion: '3',
        ...(fbConfig?.businessId ? { setup: { business: { id: fbConfig.businessId } } } : {})
      };
      const fbDialogUrl = `https://www.facebook.com/v21.0/dialog/oauth?client_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=whatsapp_business_management,whatsapp_business_messaging&auth_type=rerequest&response_type=code&extras=${encodeURIComponent(JSON.stringify(extrasPayload))}`;
      
      const width = 640;
      const height = 750;
      const left = window.screen.width / 2 - width / 2;
      const top = window.screen.height / 2 - height / 2;
      
      const popup = window.open(
        fbDialogUrl,
        'FacebookLogin',
        `toolbar=no, location=no, directories=no, status=no, menubar=no, scrollbars=yes, resizable=yes, copyhistory=no, width=${width}, height=${height}, top=${top}, left=${left}`
      );

      if (!popup || popup.closed || typeof popup.closed === 'undefined') {
        // Fallback if browser blocks popups: Open in new tab
        window.open(fbDialogUrl, '_blank');
      }
    }
  };

  // Send authorization code and session metadata to backend
  const handleCompleteSignup = async (authCode, options = {}) => {
    try {
      const currentSession = sessionDataRef.current || {};
      const payload = {
        code: authCode,
        wabaId: currentSession.wabaId,
        phoneNumberId: currentSession.phoneNumberId,
        isFbSdk: Boolean(options.isFbSdk),
        ...(options.redirectUri ? { redirectUri: options.redirectUri } : {}),
        ...(options.state ? { state: options.state } : {})
      };

      const res = await api.post('/whatsapp/accounts/connect/complete', payload);
      if (res.data?.success) {
        forceOAuthPopupRef.current = false;
        try {
          sessionStorage.removeItem('wa_prefer_full_oauth_popup');
        } catch (_) {}
        if (onSuccess) onSuccess(res.data.data);
      }
    } catch (err) {
      console.error('[MetaEmbeddedSignup] Backend onboarding failed:', err);
      const errCode = err.response?.data?.error?.code;
      if (errCode === 'MISSING_WABA_ACCESS') {
        forceOAuthPopupRef.current = true;
        try {
          sessionStorage.setItem('wa_prefer_full_oauth_popup', '1');
        } catch (_) {}
      }
      const errMsg = err.response?.data?.error?.message || err.response?.data?.message || err.message || 'Failed to complete WhatsApp onboarding';
      if (onError) onError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const isEmerald = variant === 'emerald';

  return (
    <button
      type="button"
      className={`btn d-inline-flex align-items-center gap-2 fw-semibold shadow-sm ${isEmerald ? 'text-white' : 'btn-primary'} ${className}`}
      style={{
        backgroundColor: isEmerald ? '#1cc861' : '#1877F2',
        borderColor: isEmerald ? '#1cc861' : '#1877F2',
        padding: '10px 20px',
        borderRadius: '8px'
      }}
      onClick={handleLaunchSignup}
      disabled={loading}
    >
      {loading ? (
        <>
          <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
          <span>Connecting to Meta...</span>
        </>
      ) : (
        <>
          <i className="bi bi-facebook fs-5"></i>
          <span>{buttonText}</span>
        </>
      )}
    </button>
  );
}
