import React from 'react';
import { registerRoot, Composition } from 'remotion';
import { Video, TOTAL, PosterArt } from './Video.jsx';

const Root = () => (
  <>
    <Composition id="CompanyLensPromo" component={Video} durationInFrames={TOTAL} fps={30} width={1920} height={1080} />
    <Composition id="Thumbnail" component={PosterArt} durationInFrames={1} fps={30} width={1920} height={1080} />
  </>
);
registerRoot(Root);
