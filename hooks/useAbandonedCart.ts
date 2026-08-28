import { useState, useEffect } from 'react';
import { CartItem } from '../types';

export function useAbandonedCart(cart: CartItem[], simulateAbandonedHours: boolean = false) {
  const [showAbandonedNotification, setShowAbandonedNotification] = useState<boolean>(false);

  useEffect(() => {
    if (!cart || cart.length === 0) {
      setShowAbandonedNotification(false);
      return;
    }

    let cartStartTime = Date.now();
    try {
      const storedTime = localStorage.getItem('alaa_cart_start_time');
      if (storedTime) {
        cartStartTime = parseInt(storedTime, 10);
      } else {
        localStorage.setItem('alaa_cart_start_time', cartStartTime.toString());
      }
    } catch (_) {}

    const checkCartTimeout = () => {
      const oneHourInMs = 3600000;
      const elapsedTime = Date.now() - cartStartTime;
      const hasDismissed = sessionStorage.getItem('alaa_abandoned_dismissed') === 'true';

      if (!hasDismissed && (elapsedTime > oneHourInMs || simulateAbandonedHours)) {
        setShowAbandonedNotification(true);
      } else {
        setShowAbandonedNotification(false);
      }
    };

    checkCartTimeout();
    const interval = setInterval(checkCartTimeout, 30000);

    return () => clearInterval(interval);
  }, [cart, simulateAbandonedHours]);

  useEffect(() => {
    if (!cart || cart.length === 0) {
      try {
        localStorage.removeItem('alaa_cart_start_time');
        sessionStorage.removeItem('alaa_abandoned_dismissed');
      } catch (_) {}
    }
  }, [cart]);

  const dismissAbandonedNotification = () => {
    setShowAbandonedNotification(false);
    try {
      sessionStorage.setItem('alaa_abandoned_dismissed', 'true');
    } catch (_) {}
  };

  return {
    showAbandonedNotification,
    dismissAbandonedNotification,
  };
}
