import React from 'react';
import '../styles/planAccess.css';

export default function PlanAccessLoading() {
  return (
    <div className="plan-access-loading" dir="rtl" role="status">
      <div className="plan-access-spinner" aria-hidden="true"></div>
      <p>براہ کرم انتظار فرمائیں...</p>
    </div>
  );
}
