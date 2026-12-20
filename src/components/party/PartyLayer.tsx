import React, { Suspense, lazy } from 'react';
import { useParty } from '../../party/PartyContext';

// Loaded on demand: most sessions never open the party game.
const PartyHub = lazy(() => import('./PartyHub'));
const PartyRoom = lazy(() => import('./PartyRoom'));
const MafiaHub = lazy(() => import('../mafia/MafiaHub'));
const MafiaRoom = lazy(() => import('../mafia/MafiaRoom'));

/** The party games' sheets and full-screen rooms (Survey Showdown, Midnight Mafia), available signed in or not. */
const PartyLayer: React.FC = () => {
  const { hub, session } = useParty();
  return (
    <Suspense fallback={null}>
      {hub && (hub.game === 'mafia' ? <MafiaHub /> : <PartyHub />)}
      {session && (session.game === 'mafia' ? <MafiaRoom /> : <PartyRoom />)}
    </Suspense>
  );
};

export default PartyLayer;
