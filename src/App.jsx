import { BrowserRouter as Router, Routes, Route, NavLink, useLocation, Navigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useState, useEffect, useRef } from 'react';
import { MadrasaProvider, useMadrasa } from './context/MadrasaContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { getPlanDetails } from './constants/defaults';
import { getAccess } from './constants/planAccess';
import ProtectedRoute from './components/ProtectedRoute';
import PlanGate from './components/PlanGate';
import ErrorBoundary from './components/ErrorBoundary';
import AiChatbot from './components/AiChatbot';
import './index.css'; // Global CSS
import './App.css';

import Dashboard from './pages/Dashboard';
import Admissions from './pages/Admissions';
import Entry from './pages/Entry';
import Records from './pages/Records';
import Staff from './pages/Staff';
import Exams from './pages/Exams';
import AiListen from './pages/AiListen';
import Fees from './pages/Fees';
import Attendance from './pages/Attendance';
import Payroll from './pages/Payroll';
import TasksReminders from './pages/TasksReminders';
import Login from './pages/Login';
import SuperAdmin from './pages/SuperAdmin';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import ProfileModal from './components/ProfileModal';

const MAX_LOGO_SIZE_BYTES = 500 * 1024;
const LOGO_SIZE_ERROR_URDU = 'لوگو فائل 500KB سے بڑی ہے۔ برائے مہربانی 500KB یا اس سے کم سائز کی تصویر منتخب کریں۔';
const LOGO_TYPE_ERROR_URDU = 'برائے مہربانی درست تصویر کی فائل منتخب کریں۔';

export function MainHeader({
  theme,
  toggleTheme,
  isMobileNavOpen = false,
  toggleMobileNav = () => {},
  hamburgerBtnRef = null
}) {
  const {
    activeMadrasa,
    activeLogo,
    uploadLogo,
    removeLogo,
    activeStudentsCount,
    maxStudents,
    planName
  } = useMadrasa();
  const { user, profile, role, signOut } = useAuth();
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [profileModalSection, setProfileModalSection] = useState('password');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [logoGuideAction, setLogoGuideAction] = useState(null);
  const settingsDropdownRef = useRef(null);
  const logoUploadInputRef = useRef(null);
  const logoUpdateInputRef = useRef(null);

  // Close dropdown on outside click or ESC key
  useEffect(() => {
    if (!isSettingsOpen) return;

    const handleClickOutside = (e) => {
      if (settingsDropdownRef.current && !settingsDropdownRef.current.contains(e.target)) {
        setIsSettingsOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsSettingsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSettingsOpen]);

  useEffect(() => {
    if (!logoGuideAction) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setLogoGuideAction(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [logoGuideAction]);

  const openLogoGuide = (action) => {
    setIsSettingsOpen(false);
    setLogoGuideAction(action);
  };

  const closeLogoGuide = () => {
    setLogoGuideAction(null);
  };

  const handleLogoGuideSelect = () => {
    const action = logoGuideAction;
    setLogoGuideAction(null);
    if (action === 'update') {
      logoUpdateInputRef.current?.click();
    } else {
      logoUploadInputRef.current?.click();
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type || !file.type.startsWith('image/')) {
        alert(LOGO_TYPE_ERROR_URDU);
      } else if (file.size > MAX_LOGO_SIZE_BYTES) {
        alert(LOGO_SIZE_ERROR_URDU);
      } else {
        try {
          await uploadLogo(file);
        } catch (err) {
          alert(err?.message || 'لوگو اپ لوڈ کرنے میں مسئلہ پیش آیا۔ دوبارہ کوشش کریں۔');
        }
      }
    }
    // Clear input value so same file can be chosen again if needed
    e.target.value = '';
  };

  const getRoleLabel = (r) => {
    switch (r) {
      case 'super_admin': return 'سپر ایڈمن';
      case 'admin': return 'مہتمم / ایڈمن';
      case 'teacher': return 'استاد / ٹیچر';
      default: return 'کاربر';
    }
  };

  const displayName = activeMadrasa?.name || (role === 'super_admin' ? 'جامعہ حفظ منیجر — پورٹل' : 'جامعہ حفظ منیجر');
  const isSuperAdminUser = role === 'super_admin';
  const effectiveMaxStudents = Number(maxStudents || activeMadrasa?.max_students || 50);
  const resolvedPlanDetails = getPlanDetails(planName || activeMadrasa?.plan_name, effectiveMaxStudents);
  const currentStudentsCount = Number(activeStudentsCount || 0);
  const usagePercent = effectiveMaxStudents > 0 ? Math.min(100, Math.round((currentStudentsCount / effectiveMaxStudents) * 100)) : 0;
  const isQuotaFull = currentStudentsCount >= effectiveMaxStudents;
  const isNearQuota = !isQuotaFull && usagePercent >= 85;

  // Compute active plan representation for ALL authenticated users (including Super Admin)
  const currentActivePlanInfo = isSuperAdminUser
    ? {
        name: 'سپر ایڈمن پورٹل',
        badgeText: 'سپر ایڈمن (لامحدود)',
        planDescription: activeMadrasa
          ? `آپ اس وقت بطور سپر ایڈمن ${activeMadrasa.name} کی نگرانی کر رہے ہیں (لامحدود کوٹہ)`
          : 'آپ اس وقت سسٹم سپر ایڈمن (لامحدود کوٹہ و اختیارات) استعمال کر رہے ہیں',
        quotaText: 'لامحدود گنجائش',
        currentStudentsCount,
        maxStudents: 'لامحدود',
        usagePercent: 100,
        isQuotaFull: false,
        isNearQuota: false,
        isSuperAdmin: true,
        pillClass: 'plan-pill-super'
      }
    : {
        ...resolvedPlanDetails,
        planDescription: `آپ اس وقت ${resolvedPlanDetails.name} استعمال کر رہے ہیں`,
        quotaText: `${currentStudentsCount} / ${effectiveMaxStudents}`,
        currentStudentsCount,
        maxStudents: effectiveMaxStudents,
        usagePercent,
        isQuotaFull,
        isNearQuota,
        isSuperAdmin: false,
        pillClass: isQuotaFull ? 'plan-pill-full' : (isNearQuota ? 'plan-pill-warning' : 'plan-pill-ok')
      };

  const planSummaryPayload = currentActivePlanInfo;

  return (
    <div className="card-header-top" style={{ position: 'relative', zIndex: 100, overflow: 'visible' }}>
      <div className="header-main-flex" style={{ position: 'relative', zIndex: 100, overflow: 'visible' }}>
        
        {/* Right Section (in RTL): Active Madrasa Branding & Title */}
        <div className="header-branding">
          <div className="madrasa-logo-wrapper">
            {activeLogo ? (
              <img src={activeLogo} alt={displayName} style={{ width: '100%', height: '100%', objectFit: 'contain', padding: '4px' }} />
            ) : (
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
                <line x1="12" y1="6" x2="12" y2="12"></line>
                <line x1="9" y1="9" x2="15" y2="9"></line>
              </svg>
            )}
          </div>

          <div>
            <h1 className="madrasa-title">{displayName}</h1>
            <div className="madrasa-subtitle">تعلیمی و حاضری ریکارڈ سسٹم</div>
          </div>
        </div>

        {/* Controls Section: Theme Toggle, User Profile & Settings Dropdown */}
        <div className="header-controls-container" style={{ position: 'relative', zIndex: 100, overflow: 'visible' }}>
          <div className="header-actions-row" style={{ position: 'relative', zIndex: 100, overflow: 'visible' }}>
            
            {/* 1. Mobile Hamburger Menu Toggle Button (Right side on mobile in RTL) */}
            <button
              ref={hamburgerBtnRef}
              type="button"
              className={`mobile-hamburger-btn ${isMobileNavOpen ? 'active' : ''}`}
              id="mobileHamburgerBtn"
              onClick={toggleMobileNav}
              aria-label={isMobileNavOpen ? "مینو بند کریں" : "مینو کھولیں"}
              aria-expanded={isMobileNavOpen}
              title={isMobileNavOpen ? "مینو بند کریں" : "مینو کھولیں"}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {isMobileNavOpen ? (
                  <>
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </>
                ) : (
                  <>
                    <line x1="3" y1="12" x2="21" y2="12"></line>
                    <line x1="3" y1="6" x2="21" y2="6"></line>
                    <line x1="3" y1="18" x2="21" y2="18"></line>
                  </>
                )}
              </svg>
            </button>

            {/* 2. Dark/Light Mode Toggle Button (Center on mobile in RTL) */}
            <button className="single-theme-toggle" id="singleThemeToggleBtn" onClick={toggleTheme} title={theme === 'dark' ? 'لائٹ موڈ' : 'ڈارک موڈ'} aria-label="Toggle Theme">
              <svg className="sun-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="5" fill="currentColor" fillOpacity="0.15"></circle>
                <line x1="12" y1="1" x2="12" y2="3"></line>
                <line x1="12" y1="21" x2="12" y2="23"></line>
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
                <line x1="1" y1="12" x2="3" y2="12"></line>
                <line x1="21" y1="12" x2="23" y2="12"></line>
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
              </svg>
              <svg className="moon-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill="currentColor" fillOpacity="0.15"></path>
              </svg>
            </button>

            {/* Authenticated User Profile & Settings Dropdown */}
            {user ? (
              <div className="user-profile-badge" ref={settingsDropdownRef} style={{ position: 'relative', zIndex: 1000, overflow: 'visible' }}>
                <button
                  type="button"
                  className="user-profile-trigger"
                  onClick={() => setIsSettingsOpen(prev => !prev)}
                  title={`آپ اس وقت ${currentActivePlanInfo.name} استعمال کر رہے ہیں`}
                >
                  {/* Profile Picture */}
                  <div className="user-avatar-circle">
                    {profile?.avatar_url ? (
                      <img
                        src={profile.avatar_url}
                        alt={profile?.full_name || 'Avatar'}
                        className="user-avatar-img"
                      />
                    ) : (
                      (profile?.full_name || user.email || 'U')[0].toUpperCase()
                    )}
                  </div>

                  {/* User Identity: Name, Role & Current Plan Pill */}
                  <div className="user-info-text">
                    <span className="user-name">{profile?.full_name || user.email.split('@')[0]}</span>
                    <div className="user-sub-badges">
                      <span className="user-role-badge">{getRoleLabel(role)}</span>
                      <span className={`user-plan-pill ${currentActivePlanInfo.pillClass}`}>
                        {currentActivePlanInfo.badgeText}
                      </span>
                    </div>
                  </div>
                </button>

                {/* Settings Trigger Icon */}
                <button
                  type="button"
                  id="userSettingsMenuBtn"
                  className={`settings-icon-btn ${isSettingsOpen ? 'active' : ''}`}
                  onClick={() => setIsSettingsOpen(prev => !prev)}
                  aria-label="ترتیبات اور اختیارات"
                  aria-haspopup="true"
                  aria-expanded={isSettingsOpen}
                  title="ترتیبات"
                >
                  <svg className="settings-cog-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="3"></circle>
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                  </svg>
                </button>

                {/* Settings Dropdown Menu */}
                {isSettingsOpen && (
                  <div className="settings-dropdown-menu" role="menu" aria-orientation="vertical" style={{ position: 'absolute', zIndex: 99999, maxHeight: 'calc(100vh - 200px)', overflowY: 'auto', overscrollBehavior: 'contain' }}>
                    <div className="settings-dropdown-header">
                      <div className="settings-user-preview">
                        <div className="settings-mini-avatar">
                          {profile?.avatar_url ? (
                            <img src={profile.avatar_url} alt="Profile" />
                          ) : (
                            (profile?.full_name || user.email || 'U')[0].toUpperCase()
                          )}
                        </div>
                        <div className="settings-user-meta">
                          <span className="settings-user-title">{profile?.full_name || user.email.split('@')[0]}</span>
                          <span className="settings-user-sub">{getRoleLabel(role)}</span>
                        </div>
                      </div>

                      <div className={`settings-plan-card ${currentActivePlanInfo.isSuperAdmin ? 'plan-super' : (currentActivePlanInfo.isQuotaFull ? 'plan-full' : (currentActivePlanInfo.isNearQuota ? 'plan-warning' : ''))}`}>
                        <div className="settings-plan-top">
                          <span className="settings-plan-label">موجودہ پلان</span>
                          <span className="settings-plan-badge">{currentActivePlanInfo.badgeText}</span>
                        </div>
                        <div className="settings-plan-desc">
                          {currentActivePlanInfo.planDescription}
                        </div>
                        <div className="settings-plan-quota-row">
                          <span>طلباء کی گنجائش</span>
                          <span className="settings-plan-count">
                            {currentActivePlanInfo.quotaText}
                          </span>
                        </div>
                        {!currentActivePlanInfo.isSuperAdmin && (
                          <div className="settings-plan-progress-track" aria-hidden="true">
                            <div
                              className="settings-plan-progress-fill"
                              style={{ width: `${currentActivePlanInfo.usagePercent}%` }}
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="settings-dropdown-body">
                      {/* Change Password */}
                      <button
                        type="button"
                        className="settings-dropdown-item"
                        id="menuItemChangePassword"
                        role="menuitem"
                        onClick={() => {
                          setIsSettingsOpen(false);
                          setProfileModalSection('password');
                          setIsProfileModalOpen(true);
                        }}
                      >
                        <span className="settings-item-icon">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                          </svg>
                        </span>
                        <span className="settings-item-label">پاسورڈ تبدیل کریں</span>
                      </button>

                      {/* Upload/Update Profile Picture */}
                      <button
                        type="button"
                        className="settings-dropdown-item"
                        id="menuItemUploadAvatar"
                        role="menuitem"
                        onClick={() => {
                          setIsSettingsOpen(false);
                          setProfileModalSection('avatar');
                          setIsProfileModalOpen(true);
                        }}
                      >
                        <span className="settings-item-icon">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                            <circle cx="12" cy="13" r="4"></circle>
                          </svg>
                        </span>
                        <span className="settings-item-label">پروفائل تصویر اپ لوڈ / اپ ڈیٹ کریں</span>
                      </button>

                      {/* Logo Actions (admin / super_admin) */}
                      {(role === 'admin' || role === 'super_admin') && (
                        <>
                          {/* Upload Logo */}
                          <button
                            type="button"
                            className="settings-dropdown-item"
                            id="menuItemUploadLogo"
                            role="menuitem"
                            onClick={() => openLogoGuide('upload')}
                          >
                            <span className="settings-item-icon">
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                                <polyline points="17 8 12 3 7 8"></polyline>
                                <line x1="12" y1="3" x2="12" y2="15"></line>
                              </svg>
                            </span>
                            <span className="settings-item-label">لوگو اپ لوڈ کریں</span>
                          </button>

                          {/* Update Logo */}
                          <button
                            type="button"
                            className="settings-dropdown-item"
                            id="menuItemUpdateLogo"
                            role="menuitem"
                            onClick={() => openLogoGuide('update')}
                          >
                            <span className="settings-item-icon">
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="23 4 23 10 17 10"></polyline>
                                <polyline points="1 20 1 14 7 14"></polyline>
                                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
                              </svg>
                            </span>
                            <span className="settings-item-label">لوگو تبدیل / اپ ڈیٹ کریں</span>
                          </button>

                          {/* Delete Logo Option (if activeLogo is present) */}
                          {activeLogo && (
                            <button
                              type="button"
                              className="settings-dropdown-item warning"
                              id="menuItemRemoveLogo"
                              role="menuitem"
                              onClick={async () => {
                                setIsSettingsOpen(false);
                                try {
                                  await removeLogo();
                                } catch (err) {
                                  alert(err?.message || 'لوگو حذف کرنے میں مسئلہ پیش آیا۔ دوبارہ کوشش کریں۔');
                                }
                              }}
                            >
                              <span className="settings-item-icon">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="3 6 5 6 21 6"></polyline>
                                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                </svg>
                              </span>
                              <span className="settings-item-label">لوگو حذف کریں</span>
                            </button>
                          )}
                        </>
                      )}

                      {/* Divider */}
                      <div className="settings-dropdown-divider" />

                      {/* Logout */}
                      <button
                        type="button"
                        className="settings-dropdown-item danger"
                        id="menuItemLogout"
                        role="menuitem"
                        onClick={() => {
                          setIsSettingsOpen(false);
                          signOut();
                        }}
                      >
                        <span className="settings-item-icon">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                            <polyline points="16 17 21 12 16 7"></polyline>
                            <line x1="21" y1="12" x2="9" y2="12"></line>
                          </svg>
                        </span>
                        <span className="settings-item-label">لاگ آؤٹ</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            {/* Hidden Inputs for Logo Upload & Update */}
            {(role === 'admin' || role === 'super_admin') && (
              <>
                <input
                  type="file"
                  ref={logoUploadInputRef}
                  id="madrasaHeaderLogoUploadInput"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  style={{ display: 'none' }}
                />
                <input
                  type="file"
                  ref={logoUpdateInputRef}
                  id="madrasaHeaderLogoUpdateInput"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  style={{ display: 'none' }}
                />
              </>
            )}

          </div>
        </div>

        {isProfileModalOpen && (
          <ProfileModal
            isOpen={isProfileModalOpen}
            onClose={() => setIsProfileModalOpen(false)}
            initialSection={profileModalSection}
            planSummary={planSummaryPayload}
          />
        )}

        {logoGuideAction && typeof document !== 'undefined' && createPortal(
          <div
            className="logo-guide-overlay"
            dir="rtl"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                closeLogoGuide();
              }
            }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 100000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              boxSizing: 'border-box',
              background: 'rgba(2, 6, 23, 0.58)'
            }}
          >
            <div
              className="logo-guide-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="logoGuideTitle"
              style={{
                width: '100%',
                maxWidth: '430px',
                maxHeight: 'calc(100vh - 32px)',
                overflowY: 'auto',
                background: 'var(--card, #ffffff)',
                color: 'var(--text, #0f172a)',
                border: '1px solid var(--border, #e2e8f0)',
                borderRadius: '16px',
                boxShadow: 'var(--shadow-lg, 0 22px 55px rgba(0, 0, 0, 0.28))',
                padding: '22px 22px 18px',
                boxSizing: 'border-box',
                direction: 'rtl',
                textAlign: 'right'
              }}
            >
              <div
                id="logoGuideTitle"
                role="heading"
                aria-level="2"
                style={{
                  margin: '0 0 14px',
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  lineHeight: 1.6,
                  color: 'var(--text, #0f172a)',
                  background: 'transparent',
                  textAlign: 'right'
                }}
              >
                لوگو اپ لوڈ کرنے کی ہدایات
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  marginBottom: '18px',
                  fontSize: '0.92rem',
                  fontWeight: 500,
                  lineHeight: 1.8,
                  color: 'var(--text, #0f172a)'
                }}
              >
                <p style={{ margin: 0 }}>مربع شکل (1:1)</p>
                <p style={{ margin: 0 }}>تقریباً 500×500 پکسل</p>
                <p style={{ margin: 0 }}>PNG، شفاف پس منظر کے ساتھ</p>
                <p style={{ margin: 0 }}>سائز 500KB سے کم۔</p>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '10px',
                  justifyContent: 'flex-start'
                }}
              >
                <button
                  type="button"
                  id="logoGuideSelectBtn"
                  className="logo-guide-select-btn"
                  onClick={handleLogoGuideSelect}
                  autoFocus
                  style={{
                    flex: '1 1 160px',
                    minHeight: '42px',
                    padding: '10px 20px',
                    borderRadius: '10px',
                    border: '1px solid #2563eb',
                    background: '#2563eb',
                    color: '#ffffff',
                    fontFamily: 'inherit',
                    fontSize: '0.92rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  تصویر منتخب کریں
                </button>
                <button
                  type="button"
                  id="logoGuideCancelBtn"
                  className="logo-guide-cancel-btn"
                  onClick={closeLogoGuide}
                  style={{
                    flex: '1 1 120px',
                    minHeight: '42px',
                    padding: '10px 20px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-strong, #cbd5e1)',
                    background: 'var(--bg, #f1f5f9)',
                    color: 'var(--text, #0f172a)',
                    fontFamily: 'inherit',
                    fontSize: '0.92rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  منسوخ کریں
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      </div>
    </div>
  );
}

export function MainLayout({ theme, toggleTheme }) {
  const showAiUstad = import.meta.env.VITE_SHOW_AI_USTAD === 'true';
  const location = useLocation();
  const currentPath = location.pathname.replace(/\/+$/, '') || '/';
  const isAuthPage = ['/login', '/forgot-password', '/reset-password'].includes(currentPath);
  const { pendingSyncCount, madrasaError, planName, madrasaLoading } = useMadrasa();
  const { role, loading: authLoading } = useAuth();
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const isAccessLoading = Boolean(authLoading || madrasaLoading);
  const showFeature = (featureKey) => {
    if (isAccessLoading) return false;
    return getAccess(featureKey, { role, planName }).status !== 'hidden';
  };
  const chatbotAccess = isAccessLoading
    ? null
    : getAccess('chatbot', { role, planName });
  const mobileNavRef = useRef(null);
  const hamburgerBtnRef = useRef(null);

  // Close mobile nav on route change
  useEffect(() => {
    setIsMobileNavOpen(false);
  }, [location.pathname]);

  // Close mobile nav on click outside or Escape key
  useEffect(() => {
    if (!isMobileNavOpen) return;
    const handleClickOutside = (e) => {
      if (
        mobileNavRef.current &&
        !mobileNavRef.current.contains(e.target) &&
        hamburgerBtnRef.current &&
        !hamburgerBtnRef.current.contains(e.target)
      ) {
        setIsMobileNavOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsMobileNavOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileNavOpen]);

  if (isAuthPage) {
    return (
      <div className="auth-fullscreen-layout" dir="rtl">
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </div>
    );
  }

  return (
    <div className="wrap" dir="rtl">
      <div className="card" style={{ overflow: 'visible' }}>
        <MainHeader
          theme={theme}
          toggleTheme={toggleTheme}
          isMobileNavOpen={isMobileNavOpen}
          toggleMobileNav={() => setIsMobileNavOpen(prev => !prev)}
          hamburgerBtnRef={hamburgerBtnRef}
        />

        <nav
          ref={mobileNavRef}
          className={`tabs ${isMobileNavOpen ? 'mobile-nav-open' : 'mobile-nav-closed'}`}
          style={{ position: 'relative', zIndex: 90 }}
          aria-label="Navigation Tabs"
        >
          {role === 'super_admin' && (
            <NavLink to="/super-admin" onClick={() => setIsMobileNavOpen(false)} className={({isActive}) => isActive ? "tab-button active" : "tab-button"}>سپر ایڈمن</NavLink>
          )}
          {showFeature('dashboard') && (
            <NavLink to="/" onClick={() => setIsMobileNavOpen(false)} className={({isActive}) => isActive ? "tab-button active" : "tab-button"}>ڈیش بورڈ</NavLink>
          )}
          {showFeature('admissions.view') && (
            <NavLink to="/admissions" onClick={() => setIsMobileNavOpen(false)} className={({isActive}) => isActive ? "tab-button active" : "tab-button"}>داخلہ جات</NavLink>
          )}
          {showFeature('fees') && (
            <NavLink to="/fees" onClick={() => setIsMobileNavOpen(false)} className={({isActive}) => isActive ? "tab-button active" : "tab-button"}>فیس ریکارڈ</NavLink>
          )}
          {showFeature('entry') && (
            <NavLink to="/entry" onClick={() => setIsMobileNavOpen(false)} className={({isActive}) => isActive ? "tab-button active" : "tab-button"}>جائزہ جات</NavLink>
          )}
          {showFeature('attendance') && (
            <NavLink to="/attendance" onClick={() => setIsMobileNavOpen(false)} className={({isActive}) => isActive ? "tab-button active" : "tab-button"}>حاضری</NavLink>
          )}
          {showFeature('exams.entry') && (
            <NavLink to="/exams" onClick={() => setIsMobileNavOpen(false)} className={({isActive}) => isActive ? "tab-button active" : "tab-button"}>امتحانات</NavLink>
          )}
          {showFeature('records.dailyPerformance') && (
            <NavLink to="/records" onClick={() => setIsMobileNavOpen(false)} className={({isActive}) => isActive ? "tab-button active" : "tab-button"}>تعلیمی ریکارڈز</NavLink>
          )}
          {showFeature('staff') && (
            <NavLink to="/staff" onClick={() => setIsMobileNavOpen(false)} className={({isActive}) => isActive ? "tab-button active" : "tab-button"}>اسٹاف</NavLink>
          )}
          {showFeature('payroll') && (
            <NavLink to="/payroll" onClick={() => setIsMobileNavOpen(false)} className={({isActive}) => isActive ? "tab-button active" : "tab-button"}>تنخواہ</NavLink>
          )}
          {showAiUstad && (
            <NavLink to="/ai-listen" onClick={() => setIsMobileNavOpen(false)} className={({isActive}) => isActive ? "tab-button active" : "tab-button"}>اے آئی استاد</NavLink>
          )}
          {showFeature('tasks') && (
            <NavLink to="/tasks-reminders" onClick={() => setIsMobileNavOpen(false)} className={({isActive}) => isActive ? "tab-button active" : "tab-button"}>زیرِ غور و یادداشت</NavLink>
          )}
        </nav>

        {madrasaError && (
          <div
            className="madrasa-error-indicator"
            style={{
              backgroundColor: 'rgba(239, 68, 68, 0.12)',
              color: '#dc2626',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              borderRadius: '6px',
              padding: '8px 14px',
              margin: '10px 20px 0 20px',
              fontSize: '13px',
              fontWeight: 600,
              textAlign: 'center'
            }}
          >
            {madrasaError}
          </div>
        )}

        {pendingSyncCount > 0 && (
          <div
            className="pending-sync-indicator"
            style={{
              backgroundColor: 'rgba(245, 158, 11, 0.12)',
              color: '#b45309',
              border: '1px solid rgba(245, 158, 11, 0.3)',
              borderRadius: '6px',
              padding: '6px 14px',
              margin: '10px 20px 0 20px',
              fontSize: '13px',
              fontWeight: 500,
              textAlign: 'center'
            }}
          >
            انٹرنیٹ رابطہ معطل ہے — {pendingSyncCount} اندراج خودکار ہم وقت سازی کی قطار میں ہیں
          </div>
        )}
        
        <div className="tab-content">
          <Routes>
            <Route path="/super-admin" element={<ProtectedRoute allowedRoles={['super_admin']}><SuperAdmin /></ProtectedRoute>} />
            <Route path="/" element={<ProtectedRoute><PlanGate featureKey="dashboard"><Dashboard /></PlanGate></ProtectedRoute>} />
            <Route path="/tasks-reminders" element={<ProtectedRoute><PlanGate featureKey="tasks"><TasksReminders /></PlanGate></ProtectedRoute>} />
            <Route path="/admissions" element={<ProtectedRoute><PlanGate featureKey="admissions.view"><Admissions /></PlanGate></ProtectedRoute>} />
            <Route path="/entry" element={<ProtectedRoute><PlanGate featureKey="entry"><Entry /></PlanGate></ProtectedRoute>} />
            <Route path="/daily-performance" element={<ProtectedRoute><PlanGate featureKey="records.dailyPerformance"><Records initialSubTab="dailyPerformance" /></PlanGate></ProtectedRoute>} />
            <Route path="/records" element={<ProtectedRoute><PlanGate featureKey="records.dailyPerformance"><Records /></PlanGate></ProtectedRoute>} />
            <Route path="/staff" element={<ProtectedRoute><PlanGate featureKey="staff"><Staff /></PlanGate></ProtectedRoute>} />
            <Route path="/payroll" element={<ProtectedRoute><PlanGate featureKey="payroll"><Payroll /></PlanGate></ProtectedRoute>} />
            <Route path="/exams" element={<ProtectedRoute><PlanGate featureKey="exams.entry"><Exams /></PlanGate></ProtectedRoute>} />
            <Route
              path="/ai-listen"
              element={
                showAiUstad ? (
                  <ProtectedRoute><AiListen /></ProtectedRoute>
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />
            <Route path="/fees" element={<ProtectedRoute><PlanGate featureKey="fees"><Fees /></PlanGate></ProtectedRoute>} />
            <Route path="/attendance" element={<ProtectedRoute><PlanGate featureKey="attendance"><Attendance /></PlanGate></ProtectedRoute>} />
            <Route path="/chatbot-preview" element={<div style={{ padding: '40px', textAlign: 'center' }}><h2>اے آئی رہنما (AI Rehnuma) — لائیو چیٹ بوٹ پری ویو</h2><p style={{ color: '#64748b', marginTop: '8px' }}>تیرتے ہوئے چیٹ بوٹ آئیکن اور پاپ اپ ڈائیلاگ کو اسکرین پر کہیں بھی ماؤس یا ٹچ سے کھینچ کر منتقل کریں۔</p></div>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </div>
      {chatbotAccess && chatbotAccess.status !== 'hidden' && (
        <AiChatbot
          lockedMessage={chatbotAccess.status === 'locked' ? chatbotAccess.message : ''}
        />
      )}
    </div>
  );
}

function App() {
  const [theme, setTheme] = useState('light');

  useEffect(() => {
    const savedTheme = typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem('hifz-theme') : null;
    const hasMatchMedia = typeof window !== 'undefined' && typeof window.matchMedia === 'function';
    const prefersDark = hasMatchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    
    if (savedTheme) {
      setTheme(savedTheme);
    } else if (prefersDark) {
      setTheme('dark');
    } else {
      setTheme('light');
    }

    if (!hasMatchMedia) return;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e) => {
      const stored = typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem('hifz-theme') : null;
      if (!stored) {
        setTheme(e.matches ? 'dark' : 'light');
      }
    };
    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'dark') {
      html.setAttribute('data-theme', 'dark');
    } else {
      html.removeAttribute('data-theme');
    }
  }, [theme]);

  const toggleTheme = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem('hifz-theme', newTheme);
    }
  };

  return (
    <AuthProvider>
      <MadrasaProvider>
        <ErrorBoundary>
          <Router basename={import.meta.env.BASE_URL}>
            <MainLayout theme={theme} toggleTheme={toggleTheme} />
          </Router>
        </ErrorBoundary>
      </MadrasaProvider>
    </AuthProvider>
  );
}

export default App;
