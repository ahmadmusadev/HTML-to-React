import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useMadrasa } from '../context/MadrasaContext';
import { getAccess } from '../constants/planAccess';
import PlanLockedPage from './PlanLockedPage';
import '../styles/planAccess.css';

export default function PlanGate({ featureKey, children }) {
  const { role, loading: authLoading } = useAuth();
  const { planName, madrasaLoading } = useMadrasa();

  if (authLoading || madrasaLoading) {
    return (
      <div className="plan-access-loading" dir="rtl" role="status">
        <div className="plan-access-spinner" aria-hidden="true"></div>
        <p>براہ کرم انتظار فرمائیں...</p>
      </div>
    );
  }

  const access = getAccess(featureKey, { role, planName });

  if (access.status === 'hidden') {
    return <Navigate to="/" replace />;
  }

  if (access.status === 'locked') {
    return <PlanLockedPage message={access.message} />;
  }

  return children;
}
