import React, { Suspense, lazy } from 'react';
import { useParty } from '../../party/PartyContext';

// Loaded on demand: most sessions never open the party game.
const PartyHub = lazy(() => import('./PartyHub'));
const PartyRoom = lazy(() => import('./PartyRoom'));

/** The party game's sheet and full-screen room, available signed in or not. */
const PartyLayer: React.FC = () => {
  const { hub, session } = useParty();
  return (
    <Suspense fallback={null}>
      {hub && <PartyHub />}
      {session && <PartyRoom />}
    </Suspense>
  );
};

export default PartyLayer;
