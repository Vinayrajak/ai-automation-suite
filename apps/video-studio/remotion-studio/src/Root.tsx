import React from 'react';
import { Composition } from 'remotion';
import { ProductShowcase, ProductShowcaseProps } from './compositions/ProductShowcase';
import { CatrinEditorialReel, CatrinReelProps } from './compositions/CatrinEditorialReel';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="ProductShowcase"
        component={ProductShowcase}
        durationInFrames={450}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{
          brandName: 'AURA LABS',
          productName: 'CHRONO X',
          tagline: 'Crafted in Silence. Built for Velocity.',
          accentColor: '#38BDF8',
        }}
        calculateMetadata={({ props }: { props: ProductShowcaseProps }) => {
          return {
            durationInFrames: props.durationInFrames ?? 450,
            fps: props.fps ?? 30,
            width: props.width ?? 1920,
            height: props.height ?? 1080,
          };
        }}
      />
      <Composition
        id="CatrinEditorialReel"
        component={CatrinEditorialReel}
        durationInFrames={2042}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          videoFile: 'ref-match-edit/catrin_graded.mp4',
          captionChunks: [],
        }}
        calculateMetadata={({ props }: { props: CatrinReelProps }) => {
          return {
            durationInFrames: props.durationInFrames ?? 2042,
            fps: props.fps ?? 30,
            width: props.width ?? 1080,
            height: props.height ?? 1920,
          };
        }}
      />
    </>
  );
};
