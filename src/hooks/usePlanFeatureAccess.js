import { useAuth } from '../context/AuthContext';
import { useMadrasa } from '../context/MadrasaContext';
import { getAccess } from '../constants/planAccess';

export function usePlanFeatureAccess() {
  let auth = null;
  try {
    auth = useAuth();
  } catch {
    auth = null;
  }

  const madrasa = useMadrasa() || {};
  const authMissing = auth === null;
  const role = authMissing ? 'admin' : auth.role;
  const madrasaPlan = madrasa.planName ?? madrasa.activeMadrasa?.plan_name;
  const planName = madrasaPlan !== undefined ? madrasaPlan : 'standard_madrasa';
  const loading = Boolean(auth?.loading || madrasa.madrasaLoading);

  return {
    loading,
    role,
    planName,
    accessFor: (featureKey) => getAccess(featureKey, { role, planName }),
  };
}

export function resolveFeatureTab(items, requestedId, accessFor) {
  const isVisible = (item) => {
    const keys = item.featureKeys || [item.featureKey];
    return keys.some((key) => accessFor(key).status !== 'hidden');
  };
  const isOpen = (item) => {
    const keys = item.featureKeys || [item.featureKey];
    return keys.some((key) => accessFor(key).status === 'open');
  };

  const visible = items.filter(isVisible);
  if (visible.length === 0) return null;

  const requested = visible.find((item) => item.id === requestedId);
  if (requested) return requested.id;

  const firstOpen = visible.find(isOpen);
  return (firstOpen || visible[0]).id;
}
