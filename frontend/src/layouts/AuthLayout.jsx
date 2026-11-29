import React from 'react';
import { Outlet } from 'react-router-dom';
import iconImg from '../assets/icon.png';
import '../styles/login.css';

export default function AuthLayout() {
  return (
    <div className="auth-layout-wrapper">
      <div className="container">
        <div className="row justify-content-center">
          <div className="col-12 col-md-8 col-lg-5">
            <div className="text-center mb-4">
              <div className="d-inline-flex align-items-center justify-content-center gap-2 mb-2">
                <img
                  src={iconImg}
                  alt="DRT LIFESCIENCE"
                  style={{ height: '44px', width: 'auto', objectFit: 'contain' }}
                />
                <span
                  className="fw-bold text-dark"
                  style={{ fontFamily: "'Outfit', 'Inter', sans-serif", fontSize: '1.35rem', letterSpacing: '-0.02em' }}
                >
                  DRT LIFESCIENCE
                </span>
              </div>
              <p className="text-muted small mb-0 mx-auto" style={{ maxWidth: '420px', lineHeight: 1.5 }}>
                DRT LIFESCIENCE is a global manufacturing &amp; marketing company firmly focused on its mission to discover, develop and deliver innovative medicines that help customers to feel contented in regards to quality, price and approach.
              </p>
            </div>
            
            <div className="card auth-card">
              <div className="card-body p-4 p-md-5">
                <Outlet />
              </div>
            </div>

            <div className="text-center mt-4 text-muted small">
              &copy; {new Date().getFullYear()}{' '}
              <a
                href="https://www.techskymedia.co.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-decoration-none fw-semibold text-reset"
              >
                Techsky Media
              </a>
              . All rights reserved. Cloud API Compliant.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
