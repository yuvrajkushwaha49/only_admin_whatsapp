import React from 'react';
import { Outlet, Link } from 'react-router-dom';
import iconImg from '../assets/icon.png';
import '../styles/login.css';

export default function AuthLayout() {
  return (
    <div className="auth-layout-wrapper">
      <div className="auth-shell-container">
        {/* Centered Brand Mark above card */}
        <div className="auth-brand-header">
          <div className="auth-brand-lockup">
            <img
              src={iconImg}
              alt="DRT LIFESCIENCE"
              className="auth-brand-logo-img"
            />
            <span className="auth-brand-name">DRT LIFESCIENCE</span>
          </div>
          <span className="auth-brand-tagline">SMART WHATSAPP SOLUTIONS</span>
        </div>

        {/* Gradient-Arch Framed White Card */}
        <div className="auth-card-frame">
          <div className="auth-card-inner">
            <Outlet />
          </div>
        </div>

        {/* Subtle Footer Links */}
        <div className="auth-footer-links">
          <div className="mb-1">
            <Link to="/privacy">Privacy Policy</Link>
            <span className="auth-footer-divider">•</span>
            <Link to="/terms">Terms of Service</Link>
          </div>
          <div>
            &copy; {new Date().getFullYear()}{' '}
            <a
              href="https://www.techskymedia.co.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="fw-semibold"
            >
              Techsky Media
            </a>
            . All rights reserved.
          </div>
        </div>
      </div>
    </div>
  );
}
