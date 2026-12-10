import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import { createCurrentUser } from '../../util/testData';

import { LandingPageComponent } from './LandingPage';

const { waitFor } = testingLibrary;

describe('LandingPage', () => {
  it('renders the Fallback page on error', async () => {
    const errorMessage = 'LandingPage failed';
    let e = new Error(errorMessage);
    e.type = 'error';
    e.name = 'Test';

    const { getByText } = render(
      <LandingPageComponent pageAssetsData={null} inProgress={false} error={e} />
    );

    await waitFor(() => {
      expect(getByText('Oops, something went wrong!')).toBeInTheDocument();
      expect(getByText(errorMessage)).toBeInTheDocument();
    });
  });

  it('renders given pageAssetsData', async () => {
    const data = {
      sections: [
        {
          sectionType: 'columns',
          sectionId: 'test-section',
          numColumns: 1,
          title: { fieldType: 'heading2', content: 'Landing page' },
          description: {
            fieldType: 'paragraph',
            content: 'This is the description of the section',
          },
          blocks: [
            {
              blockType: 'defaultBlock',
              blockId: 'test-block',
              title: { fieldType: 'heading3', content: 'Block title here' },
              text: {
                fieldType: 'markdown',
                content: `**Lorem ipsum** dolor sit amet, consectetur adipiscing elit. Nulla orci nisi, lobortis sit amet posuere et, vulputate sit amet neque. Nam a est id lectus viverra sagittis. Proin sed imperdiet lorem. Duis aliquam fermentum purus, tincidunt venenatis felis gravida in. Sed imperdiet mi vitae consequat rhoncus. Sed velit leo, porta at lorem ac, iaculis fermentum leo. Morbi tellus orci, bibendum id ante vel, hendrerit efficitur lectus. Proin vitae condimentum justo. Phasellus finibus nisi quis neque feugiat, ac auctor ipsum suscipit.`,
              },
            },
          ],
        },
      ],
    };

    const { getByText } = render(
      <LandingPageComponent
        pageAssetsData={{ landingPage: { data } }}
        inProgress={false}
        error={null}
      />
    );

    await waitFor(() => {
      // Expect following texts to be found from rendered UI (inside <body>)
      expect(getByText('Landing page')).toBeInTheDocument();
      expect(getByText('This is the description of the section')).toBeInTheDocument();
      expect(getByText('Block title here')).toBeInTheDocument();
      expect(getByText('Lorem ipsum')).toBeInTheDocument();
    });
  });

  describe('home dashboard', () => {
    const heroAndColumns = {
      sections: [
        {
          sectionType: 'hero',
          sectionId: 'console-hero',
          title: { fieldType: 'heading1', content: 'Console hero title' },
        },
        {
          sectionType: 'columns',
          sectionId: 'why-cardvibe',
          numColumns: 1,
          title: { fieldType: 'heading2', content: 'Why choose CARDVIBE?' },
        },
      ],
    };

    it('replaces the Console hero and keeps the other sections for visitors', async () => {
      const { getByText, queryByText } = render(
        <LandingPageComponent
          pageAssetsData={{ landingPage: { data: heroAndColumns } }}
          inProgress={false}
          error={null}
        />
      );

      await waitFor(() => {
        expect(getByText('HomeDashboard.welcome')).toBeInTheDocument();
        expect(getByText('Why choose CARDVIBE?')).toBeInTheDocument();
      });
      expect(queryByText('Console hero title')).not.toBeInTheDocument();
    });

    it('shows signed-in members only the dashboard', async () => {
      const currentUser = createCurrentUser('user-1', {
        profile: { firstName: 'Alex', lastName: 'B', displayName: 'Alex B', abbreviatedName: 'AB' },
      });
      const { getByText, queryByText } = render(
        <LandingPageComponent
          pageAssetsData={{ landingPage: { data: heroAndColumns } }}
          inProgress={false}
          error={null}
          currentUser={currentUser}
        />
      );

      await waitFor(() => {
        expect(getByText('HomeDashboard.welcomeBack')).toBeInTheDocument();
      });
      expect(queryByText('Why choose CARDVIBE?')).not.toBeInTheDocument();
      expect(queryByText('Console hero title')).not.toBeInTheDocument();
    });
  });
});
