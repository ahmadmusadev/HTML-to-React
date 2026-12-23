import React from 'react';
import '../styles/planAccess.css';

export default function PlanLockedPage({ message }) {
  return (
    <div className="plan-locked-page" dir="rtl">
      <div className="plan-locked-card" role="alert">
        <h2 className="plan-locked-title">رسائی محدود ہے</h2>
        <p className="plan-locked-message">{message}</p>
      </div>
    </div>
  );
}
