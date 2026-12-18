import React from 'react';

interface AnimatedHeartIconProps {
  active: boolean;
  burstKey?: number;
  size?: number;
  className?: string;
}

const SPARK_ANGLES = [0, 60, 120, 180, 240, 300];

export const AnimatedHeartIcon: React.FC<AnimatedHeartIconProps> = ({
  active,
  burstKey = 0,
  size = 16,
  className = '',
}) => {
  return (
    <span className={`relative inline-flex items-center justify-center ${className}`}>
      {active && burstKey > 0 && (
        <span
          key={`burst-${burstKey}`}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          {SPARK_ANGLES.map((deg) => (
            <span
              key={deg}
              className="ui-moment-heart-spark"
              style={{ ['--spark-angle' as string]: `${deg}deg` }}
            />
          ))}
        </span>
      )}
      <svg
        key={`heart-${burstKey}-${active ? 'on' : 'off'}`}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={active ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth={2.1}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={
          active
            ? `text-rose-500 ${burstKey > 0 ? 'ui-moment-heart-pop' : ''}`
            : 'text-current transition-transform duration-150 group-hover:scale-105'
        }
      >
        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
      </svg>
    </span>
  );
};

interface AnimatedCartBagIconProps {
  checked?: boolean;
  triggerKey?: number;
  size?: number;
  className?: string;
}

export const AnimatedCartBagIcon: React.FC<AnimatedCartBagIconProps> = ({
  checked = false,
  triggerKey = 0,
  size = 15,
  className = '',
}) => {
  if (checked) {
    return (
      <svg
        key={`check-${triggerKey}`}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <path d="M5 13l4 4L19 7" className="ui-moment-check-draw" />
      </svg>
    );
  }

  return (
    <svg
      key={triggerKey > 0 ? `bag-${triggerKey}` : 'bag-static'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5 ${
        triggerKey > 0 ? 'ui-moment-bag-hop' : ''
      } ${className}`}
    >
      <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
      <path d="M3 6h18" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </svg>
  );
};

interface AnimatedSendPlaneIconProps {
  sent?: boolean;
  size?: number;
  className?: string;
}

export const AnimatedSendPlaneIcon: React.FC<AnimatedSendPlaneIconProps> = ({
  sent = false,
  size = 18,
  className = '',
}) => {
  if (sent) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <path d="M5 13l4 4L19 7" className="ui-moment-check-draw" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ui-moment-plane-icon ${className}`}
    >
      <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" />
      <path d="m21.854 2.147-10.94 10.939" />
    </svg>
  );
};

interface AnimatedOrbitalLoaderProps {
  size?: number;
  className?: string;
}

export const AnimatedOrbitalLoader: React.FC<AnimatedOrbitalLoaderProps> = ({
  size = 20,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ui-moment-ring-orbit ${className}`}
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="2.6"
      />
      <path
        d="M12 3a9 9 0 0 1 9 9"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
};
