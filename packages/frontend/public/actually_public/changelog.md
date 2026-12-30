## Version 1.10.9

*Dec 29th, 2026*

#### Improvements
- Having certain course features disabled will now hide their corresponding Insight charts
- Fix issue where some Insight charts had transparent backgrounds instead of white
- Fixed rare issue where interacting with the site too fast could cause "too many requests" errors (the client will now throttle itself)

***

## Version 1.10.8

*Dec 15th, 2026*


#### Improvements
- Fixed issue where choosing "Continue with UBC" would result in you logging in to the wrong organization
- Fixed issue where registering an account with an email that already exists in a different organization would not work

***

## Version 1.10.7

*Oct 12th, 2026*


#### Improvements
- Fixed issue where certain Chatbot queries were getting defaulted to a much smaller model for newly created courses. 

***


## Version 1.10.6 

*Oct 6th, 2026*


#### Improvements
- (!) Fixed a bug with Weekly Summary Emails where it wouldn't calculate *any* courses as inactive
  - This fixes various things, most notably is you will no longer get the email if it's only suggesting to archive courses

***


## Version 1.10.5 - Fix SSO Login Redirect

*Sep 30th, 2026*


#### Improvements
- (!) Fixes how the redirect after logging in with SSO (e.g. UBC) would not work
  - This should fix scenarios where clicking on HelpMe links on Notification Emails would just always take you to the "My Courses" page instead the intended page (like a specific Anytime Question or Comment)
- Fixed an issue for some users where Weekly Summary emails would appear to be toggled off on the Profile -> Notifications page when they were actually toggled on

***


## Version 1.10.4 - Weekly Summary Fixes, Increased Chatbot Limit for Students

*Sep 29th, 2026*


#### Improvements
- Weekly Summary Email improvements:
  - (!) Weekly Summary Emails will no longer be sent if it's only suggesting to archive courses 
  - Fixed an issue where it would always suggest archiving 'Test' courses
  - It will now also state how long it has been without any activity
  - Added each course's Semester and Section to the emails
  - 'Test' courses or courses with the 'Sometime in the Future' Semester are now excluded from Weekly Summary Emails
  - It will now suggest archiving a course under the following conditions: If its semester has ended *and* there's been no activity in 4 weeks (previously it would suggest archiving a course if its semester had ended *or* if it had no activity in the past 4 weeks).
    - For 'Forever' or No Semester courses, it will only check if there's been no activity in the past 4 weeks (same as before)
- Bumped up the limit of Chatbot Questions for students from 30 to 300 per day (it's primarily there to prevent abuse, real users shouldn't be hitting it)
- Fixed an issue where the 'Sometime in the Future' semester would not show up when creating a course
- Updated some constraints (no one has hit these before, just prematurely updating them): Max Anytime Questions per course 100 -> 1000. Max questions per queue 30 -> 50. 
- Remove redundant 'Course Invite Code' from the Course Clone form
- The default semester when creating a course is now the current semester (rather than 'No Semester')

***

## Version 1.10.3 - Chatbot and Canvas Integration Bug Fixes

*Sep 11th, 2026*


#### Improvements
- (!) Fixed an issue where Canvas Files were failing to synchronize to the Chatbot (fix applied on Sep 8th)
- Fixed an issue where Canvas Quizzes were failing to synchronize to the Chatbot
- (!) Made new Canvas integrations default to synchronize Canvas Files since many courses upload their Assignments/Syllabus/etc. as a File on Canvas (this is in addition to Canvas Pages, Assignments, and Announcements).
  - Existing configurations for have been updated for courses created in the past month.
  - As always, this can be adjusted by heading to Course Settings -> LMS Integrations -> Resource Selector -> Uncheck/Check what you want synced, and then "Save & Re-Sync Documents"
- Improved the error message when uploading a chatbot document that had no text to process
- Improved the error message when a Force Sync on an individual LMS file fails
- Improved the tooltip on the LMS Integrations page to explain that it only synchronizes published items
- Improved the Chatbot "Sorry, I couldn't find the answer" error message to include the full error
- (!) Fixed an issue where the Anytime Question Abstract Generator wasn't working
- Fixed an issue with the RAG system (specifically, the chunker) which may have occasionally caused the Chatbot to not give an answer (fix applied on Sep 10th)

***

## Version 1.10.2

*Sep 2nd, 2026*


#### Improvements
- Improved the speed at which the default model (Gemma-4-26B-A4B) performs by about 40% at the expense of the output being slightly less accurate. 
  - It should now at least match the speed that the previous default model (Qwen2.5-14B) was before the v1.10 update, but with better responses
- Adjusted the system-wide Chatbot prompt to include the current date
- Moved the "you may utilize markdown in your answers" from the default course prompt to the system-wide Chatbot prompt

***

## Version 1.10.1

*Aug 31st, 2026*


#### Improvements
- Fixed issue where Edit Queue Questions page would crash
- Added a Back button to the generic error page and replaced the "Back to Login" button with a "My Courses" button

***

## Version 1.10.0 - Notification Bell, Faster Chatbot, New AI models

*Aug 30th, 2026*


#### New Features

- ***General***
  - Added a new Notification Bell
    - Mostly used for storing Anytime Question notifications for now
    - Keeps a history of read notifications for 30? days  
  - Increased the speed of the Chatbot by ~70% by optimizing it for our server hardware. The default model is also changed to a smarter one.
    - Nerd details: We changed out part of the Chatbot's AI back end to improve performance   (specifically, we switched out Ollama with llama.cpp and optimized it for our server hardware)
    - Please email me at adam.fipke@ubc.ca if you run into any issues with the Chatbot
  - Clicking on notifications regarding Anytime Questions now takes you directly to the specific question/comment


- ***Faculty-only***
  - Added new AI models
    - Gemma-4-26B-A4B: Good balance between speed and accuracy. New Default
    - Qwen3.8-Flash-Next-177B-A6B: Slow, but accurate.
    - Qwen2.5-14b: Previous default model. Leaving it as an option in case you prefer the old model.
    - More new models may be on the horizon!
  - Uploading Chatbot Documents now properly get processed in the background, allowing you to close the tab and come back later


#### Improvements
- Improved the Anytime Question update emails to now include more information and better styling
- Reworked the Alerts system to be more robust and performant
- Added a new notification for when your Anytime Question Comment gets endorsed
- Moved an Anytime Question's "tags" to appear underneath the abstract rather than underneath the comments (should look a little nicer when the comments section is open)
- Fixed an issue where the "Ask student to rephrase their question" popup wouldn't show up right away
- Improved the "Ask student to rephrase their question" popup with 2 buttons: one that opens the modal to edit their question and one that just dismisses the popup (previously, there was an "Edit question" button that would just dismiss the modal).
- Fixed a bug where after Full Deleting a course it would still show up 
- Fixed a bug where Full Delete course would not work if there was any queue questions or chatbot questions
- Fixed an issue where not all course settings were getting copied over when cloning a course
- Fixed an issue where some professors were not getting weekly summary emails

***

## Version 1.9.0 - New Landing Page, Weekly Summary Emails, Save to Chatbot, and More

*July 1st, 2026 - Happy Canada Day!*

#### New Features

- ***General***
  - Reworked the [landing page](https://coursehelp.ubc.ca/)
    - Now with a lot more information and screenshots
  - Added an [About](https://coursehelp.ubc.ca/about) page
    - Has our Privacy Policy, Terms of Service, Changelog, an FAQ, our team, and more
  - Course Staff can now "Endorse" Anytime Question Comments
    - Endorsed comments appear first
    - Useful if you have "Allow Anytime Question Authors to make their Questions Public" enabled under Course Settings and you encourage your students to help each other


- ***Faculty-only***
  - Added Weekly Summary emails for professors
    - Includes activity, any pending Anytime Questions, and recommendations
  - Added a "Save to Chatbot" feature when posting a response to an Anytime Question
    - Allows your Chatbot to keep getting better as it gets used
  - Added a "Export Tool Usage to CSV" button under Course Settings → Export Data
    - Could be used to chart what tools (Chatbot, Anytime Questions, Queues) each student is using over time
    - Could be used to assign participation marks
  - Added "Professor Invites"
    - Works as a regular course invite except it promotes the user to a professor right away
    - Useful if you are creating the course for a fellow professor


#### Improvements

- **Fixed the refresh_token: not found issue** (probably)
  - You will need to re-create your Canvas integration one last time: Course Settings → LMS Integrations → Delete → Create LMS Integration with Canvas
  - Let me know if you encounter any issues with it - Adam
- **Fixed an issue where queues would appear unresponsive or delayed**
  - More specifically, any updates to the queue would always be 1 update behind
  - This also fixes the "Rejoin Queue" button appearing to not work, or the "You are being helped now" popup from showing up right away, the Queue Invite page being unresponsive, amongst other fixes
- **Increased Chatbot Context Cap**
  - From 4k tokens to 256k tokens, the Chatbot should now be a lot less "forgetful" when it comes to longer conversations, big course prompts, etc.
  - Note that this change was implemented May 18th, 2026
- Anytime Questions now shows "+X additional private question(s)" with improved text for when no questions have been posted
  - Students naturally ask questions in areas with the most activity, and letting them know that other students have been asking Anytime questions should help increase activity 
- Students may now specify how to pronounce their name under Profile Settings
- Clarified a lot of the text around LMS integrations
- Anytime Questions are now paginated
- Added a "There are no queues in this course" in the Queues dropdown, with instructions for creating new queues for professors
- TA Check In/Out Times page now shows when TAs mark themselves "Away" 
- Changed the "Unhappy with your answer? Convert to an Anytime Question" text to "Discuss or verify this with your professor/TA: Convert to Anytime Question"
  - Also added a "Continue Navigation" confirmation popup
- Fixed an issue where users would not get redirected to their course invite after verifying their email
- Added a button that lets you clear the cache for your backend profile (under Profile → Advanced), which might be helpful if you notice certain pieces of UI not updating when they should
- Added a "Access denied" message when trying to access a course page you lack access to instead of an infinite spinner
- Fixed an issue in the registration form where the "UBC email detected! Consider continuing with UBC" message would not appear
- After creating a course, now receives a highlight to make it easier to see on My Courses page
- Fixed an issue with Anytime Questions where the "Set question visible to all students" toggle would sometimes default to "Visible" despite showing "Hidden"
- Added a feature for LLED courses for AI Assignment Feedback (under Course Settings → Scroll down to Advanced). See its help tooltip for more info.
- Fixed an issue where the "Test Course" Semester would not show up when creating courses (and made it not show as "ended")
- Updated "Convert Chatbot/Queue Question to Anytime Question" modals to have "Appear Anonymous" or "Show Publicly" options (the latter only enabled if you have the corresponding setting enabled) 
- Re-arranged Course Features (under Course Settings) to be easier to digest
- Added an "Advanced" divider to Course Settings, amongst other re-arrangements
- Removed the Course Timezone field when created/editing courses since it's unused
- Re-arranged the features in the Add Course form and added "Anytime Questions Use Case" which is only a fancy toggle for allowing students for making their own questions public. It was done this way so that professors can get an idea on what Anytime Questions is for.
- Edit Course Form Semester Selector now shows how long ago a semester ended
- Fixed the Profile → Course Preferences table from overflowing on mobile
- Added a new "name" field when manually creating new chatbot knowledge base chunks (previously, all chunks were given the name "Manually Inserted Information" - this lets you customize it)
- Fixed an issue where course professors that lacked the "Organization Professor" role could not create an LMS/Canvas integration for their course
- Various improvements for Admins:
  - Professor Selectors now show the user's email and the search now works
  - Users Table now paginated
  - Users Table now searches by email *or* name
  - Courses Table now has more information and is sortable
  - Now have the option to fully delete courses (as opposed to just archiving them)
- Fixed issue where instead of "Wrong Password" it would say "Request failed with status code 401" when trying to login
- Minor: started keeping track of when more things are created: enrollments, question types, queue invites, queues, semesters, organizations, users, and courses.
- Fixed a minor issue where 'helping student in another course' was not working for queue invites
- Fixed a minor issue where the Checkout button on the course page would only check you out of 1 queue instead of all
- Various security improvements
- Improved various help tooltips across the site
- Various small UI fixes and adjustments

***

## Version 1.8.0 - Canvas Chatbot Embed, Away Toggle

*Jan 9th, 2026*

#### New Features

- ***General***
  - Added the ability for the **HelpMe Chatbot to be embedded inside Canvas**!
    - **UBC Faculty:** To enable this integration, contact the [LTHub](mailto:LT.hub@ubc.ca) and request HelpMe be added to your Canvas course.
    - When accessing the Canvas page with the HelpMe Chatbot, students will be prompted to login to ensure a HelpMe account is created. Afterwards, they will be auto-logged in each time
    - Staff and Students can still access their HelpMe course by visiting this site like normal
  - Added an "Away" toggle for checked-in staff in queues
    - Displays as "Away - Will be back soon" to students
- ***Faculty-only***
  - Course Invite "code" is now autogenerated
    - This "code" was only ever used in the link and not something the student needs to input themselves, but this could be confusing to professors so we simplified it
    - Now there are "Enable/Disable Invite Link" and "Regenerate Link" buttons instead of "Update Code" and "Clear Code" buttons
    - Expected flow after creating a course is to just click "Enable Invite Link" instead of setting an invite code yourself
    - Existing links are unaffected and will still work as normal
  - **Learning Management System (LMS) Integration Access Tokens**
    - LMS integrations can now be authorized using access tokens generated by the platform itself
    - Access token generation option is shown in the same dialog previously used to configure a course integration
    - When using access tokens, HelpMe can see the Canvas courses you are in
      - Additionally, with access tokens, you'll pick from a dropdown of which course you want to integrate with
      - This differs from previous behaviour which required the user to input the course ID associated with their Canvas course
    - Generated tokens can be found and managed in your profile page under 'Advanced.'
      - You can invalidate an access token at any time.
    - Access tokens are automatically refreshed when they expire, and continue to do so as needed until they are invalidated
    - **UBC Faculty:** support for API keys will be gradually removed, starting with the removal of the option to configure new integrations with API keys.
      - You will need to generate an access token from this point onward when you wish to modify your course's integration.
      - This access token can be shared between all of your HelpMe courses.

#### Improvements

- Fixed a bug where role promotions/demotions would not show up sometimes (caching issue)
- Fixed a bug where "Helping student in another course/queue" would not show up on the Queue Invite preview page
- Fixed a bug where the UserAvatar appeared squished if the "Helping student in another course" text showed 
- Fixed a bug where the Checkout button on the course page would only check you out of one queue instead of all queues
- Possibly fixed the occasional issue with the course invite redirect not working after verifying email
- Fixed an issue where accounts created with email/password were then unable to login with SSO (i.e. "Continue with UBC/Google") if the email matched. Now, they will be let in as normal
  - Also handled the case with an account created with email/password with an unverified email: When logging in with SSO the account will be converted to an SSO account

***

## Version 1.7.1 - Overview Video

*Nov 25th, 2025*

#### Improvements

- Added a new "HelpMe Overview" video to the landing page, which can also be found here: [https://youtu.be/H9ywkvDdeZ0](https://youtu.be/H9ywkvDdeZ0)
- Fixed an issue where text in queue chats could overflow
- Fixed an issue in queue chats where both users appear with the same avatar

***

## Version 1.7.0 - Canvas Quizzes Integration

*Oct 4th, 2025*


#### New Features

- ***Faculty-only***
  - Canvas Quizzes are now a resource that can be synchronized into the chatbot knowledge base
    - By default, this is ***not enabled***. To enable it, you will need to select it in the resource selector on the LMS Integrations page (under Course Settings)
      - You can then choose what quizzes you want synchronized and to what level
    - Includes 4 levels of access-control so that professors can choose how much information from the quiz they want the chatbot to have access to, these being:
      - Logistics Only (title, due dates, description, time limits)
      - Logistics & Questions
      - Logistics, Questions, and Comments (only question comments)
      - Full Access (includes quiz answers and their comments)
    - Comes with a preview of all content that would be sent to the chatbot knowledge base
    - Any chatbot citations for these quizzes takes the student to the corresponding page on Canvas (meaning students cannot access anything restricted)

#### Improvements

- Improved the "Sign Up For Notifications" popup on the queue page to immediately sign you up for notifications rather than navigating you to the corresponding profile settings page
- When registering, added a warning that asks if the user meant to login with UBC if they enter a UBC email 
  - Organizations with SSO enabled may also customize this
- The "Profile" and "Queues" dropdown menus on the navbar now are "on-click" rather than "on-hover"
  - Apologies if you have gotten used to how it worked before
- Fixed the following issues on the insights page:
  - Filters now work properly
  - Usage Over Time graph now shows correct information
  - Adjusted the names and descriptions of several graphs to use more clear terminology (e.g. questions -> queue questions. Async questions -> anytime questions, etc.) 
- Fixed an issue where students were becoming their own helper when deleting their queue questions
  - This fix was deployed on Sep 17th, and all data was corrected (the only thing this affected was some charts on the Insights page)
- Removed the "this model can process visual/text input" indicators in the course chatbot settings as this doesn't actually affect anything to do with how the chatbot works or behaves at this time
- Fixed an issue where the search on the chatbot knowledge base page was getting reset after updating or editing a chunk
- Fixed some weird behaviour when repeatedly saving the TA Notes on the queue page
- Added the totals of each role on the Course Roster page
- Made semester start and end dates optional
- Fixed an issue where organization professors were unable to archive their own courses
- Fixed an issue where TA notes were not being shown on the "queue preview" page (this is the page shown when a student clicks/scans a Queue Invite link before logging in)



***

## Version 1.6.2 - Bug Fixes

*Sep 16th, 2025*

#### Improvements

- Fixed an issue on the login page where the organization selector was selecting UBC but not showing the login options in some cases
- Improved the text when no courses are found on the 'My Courses' page
- When creating courses, ended semesters now aren't selectable
- When editing courses, ended semesters are now shown that they are ended and will show a warning as such
- Made some improvements to the answers the System chatbot gives
- Fixed an issue where navigation links were cut off on tablet sizes

***

## Version 1.6.1 - Bug Fixes

*Sep 7th, 2025*

#### Improvements

- Fixed an issue where queues were not showing up-to-date information
- Fixed an issue where uploading too many documents to the chatbot at the same time would result in an error 
- Fixed an issue where .md documents uploaded via github to the chatbot were giving errors
- Fixed an issue where tables in chatbot responses would overflow. They should now have a horizontal scroll bar
- Fixed a small bug where Start Date would appear as invalid when converting a one-time calendar event to a recurring one
- Fixed an issue where calendar events could not be converted from recurring to one-time events
- Various security improvements and fixes 

***

## Version 1.6.0 - Canvas Files Integration, Queue -> Anytime Question Conversion, Improved Login Redirect

*Aug 24th, 2025*


#### New Features

- ***General***
  - Students now have the option to convert their Queue questions to Anytime questions after the last staff member checks-out of the queue (previously, they only had the option to stay or leave the queue)
  - Anytime Questions now have a button that will use AI to generate an abstract based on the question text
  - Improved Login Redirect
    - After trying to access a page while logged out, you will be redirected to the login page, and then redirected *back* to the page you were trying to access rather than to My Courses or a course home page
- ***Faculty-only***
  - Canvas Files are now a resource that can be synchronized into the chatbot knowledge base
    - These files are not stored on HelpMe directly
    - Any citations to these documents will link to the file on Canvas directly (meaning that protected Canvas documents can still be uploaded to the Chatbot without worry that students can access it)
  - Anytime Questions' "Needs Attention" emails now receive a reply when someone else helps the question
    - This should help scenarios of many profs/TAs all needing to login just to find out a different TA already helped them
  - Added newer, faster, better (probably) local LLM models 


#### Improvements

- Added Organization-level chatbot settings, allowing organization admins to limit what LLM models can be used based on the organization's requirements
  - For example, in order to comply with UBC's PIA professors must not be allowed to choose OpenAI models for their courses since these models communicate with OpenAI servers (apparently a tooltip explaining as such is not enough) 
  - This will be further expanded to allow for per-faculty customization in the future
- Anytime Questions' "Needs Attention" emails are now sent as one email to all profs/TAs rather than to each individually
  - This allows staff members to optionally discuss an Anytime question with each other before/after a response is made if they would like  
- Fixed an issue where chatbot responses would have weird formatting issues whenever responses contained multiple $ signs
- Fixed an issue where chatbot responses would overflow outside its chat box for formulas
- Improved loading performance on the LMS Integrations page
- Fixed an issue where unpublished Canvas pages were being auto-synchronized into the chatbot. Previously synchronized unpublished pages will automatically be removed from the chatbot's knowledgebase in the next sync
- Improved LMS synchronization behavior and improved user feedback after triggering a force synchronization
- Improved the login page to combine the organization selector with the rest of the login page, with UBC default selected 
- Fixed an issue where after getting invited to a course, you would always be redirected into that course for subsequent logins
  - Should now be less annoying if you have multiple courses
  - Was intentionally not fixed since it resulted in less clicks needed in some instances, but the improved login redirect does a much better (and predictable) job
- Various security improvements and fixes

***

## Version 1.5.2 - Chatbot Configuration Tutorial, Canvas Pages Synchronization, More Anytime Options 

*July 19th, 2025*

#### New Features

- ***General***
  - Students now have the option to "Appear Anonymous?" and "Show Publicly?" when creating Anytime Questions
    - Previously, students *always* appeared anonymous and whether or not it was public was entirely controlled by the professor
    - Includes the following course settings to customize:
      - Anytime Questions Anonymous by Default: Whether or not "Appear Anonymous?" is default to true or false (default is true)
      - Allow Anytime Question Authors to make their Questions Public: Whether or not the "Show Publicly?" option is available to students (default is **false**, meaning that the "Show Publicly" option will not show up for students in your course until you toggle this) 
    - Staff also have the power to override whatever the student sets for Show Publicly (with a warning)
  - Students also have the option of whether or not their comments are anonymous (previously, they were always anonymous)
- ***Faculty-only***
  - Created a Chatbot Configuration Tutorial, which you can view here: [https://youtu.be/Y8v8HfEpkqo](https://youtu.be/Y8v8HfEpkqo)
  - Canvas Pages are now a resource that can be synchronized into the chatbot knowledge base
    - Any citations to these pages will link to the page on Canvas directly


#### Improvements

- Updated and added new Help tooltips on the chatbot settings pages with links to the new tutorial video at various timestamps 
- Freshened up the landing page with a better description of the site
- Changed the default document threshold for the chatbot to 0.55 (from 0.6), as from some testing 0.6 was too high a threshold to meet for many chunks
- Fixed some issues with the sorting on the Anytime Question Hub page
- Fixed an issue where students could technically overwrite a human-given response with a new AI answer when editing their Anytime Question
- Modified the UI to allow staff members to also edit their Anytime Questions, and not just limited to posting a response
- Adjusted the search on Chatbot Knowledge Base page to allow for searching of both chunk name and content (previously it just searched content)
- Adjusted the search on Edit Chatbot Questions page to allow for searching of both answers and questions (previously it just searched questions)
- Fixed small issue where Anytime Questions to the Chatbot always included the words "Question Abstract", "Question Text", and "Question Types" even if those fields were empty
- Fixed an issue where requests that took longer than 60s would appear to fail (happens when uploading big chatbot documents, it would still succeed just tell the user it failed)

***

## Version 1.5.1 

*July 8th, 2025*

#### Improvements

- Fixed an issue where "Parse document as slides" option was summarizing way too much. It should be *a lot* better now!
- Improved the UX when uploading documents to the chatbot (you are no longer stuck waiting in the modal until it completes and can look at other pages on the site in the meantime)
- Professors can no longer demote themselves
- Adjusted the "speed" rating on the tooltips for the AI models now that Qwen's speed far surpasses the OpenAI models
- Improved performance of various actions around Anytime Questions by sending emails asynchronously
- Fixed an issue where "think" text from the AI would appear and clutter emails for Anytime Questions 

***

## Version 1.5.0 - Semesters, Course Cloning, View Your Chatbot Conversations

*July 5th, 2025*

#### New Features

- ***General***
  - Users can now see their chatbot history for all previous conversations (under Profile page)
  - Added a condensed version of the "My Courses" page that shows the courses in a table
    - Users can also Favourite/Unfavourite courses on the table view to remove them from the standard card view, akin to Canvas  
- ***Faculty-only***
  - Added a new semester system
    - Instead of typing a string, you choose from a list when creating/editing a course
    - Courses on "My Courses" page are sorted by their semester's end date 
    - If there is a semester that does not yet exist, professors can go to the "Semester Management" page to create a new one
    - All previous courses have been moved to the new system
  - Added course cloning
    - With customization on what items you want to clone
  - Added a Resource Selector for LMS integrations, allowing professors to choose what types of resources to synchronize with the chatbot
  - Added a new Question Types over Time insight

#### Improvements

- Made sweeping changes to backend systems to improve security, performance, and maintainability
  - Please let us know of any weird behavior or bugs you come across
- Changed language from "Login with UBC/Google" to "Continue with", and added a (recommended) underneath UBC login (or under Google for organizations that lack SSO login)
- Fixed an issue where the "Enable Notifications" popup in queues would keep appearing more than intended
- Fixed an issue where professors were able to hit a cap for asking chatbot questions, and upon doing so, the system disallowing them from interacting with anything chatbot related
- Renamed the "Chatbot Document Chunks" page to "Chatbot Knowledge Base" 
- Fixed an issue where professors could not remove admins from their course
- Added a way to "Decline" a course invite, which just takes you to the "My Courses" page
- Improved and clarified tooltips in several areas (e.g. for course creation and around the chatbot)
- Gave titles to updates in the changelog
- Improved load times on LMS Integrations page
- Added a warning for courses with long names
- Fixed an issue where chatbot citations with long document names were not truncated
- Added a way for admins to keep track of when new users join the system, when their role changes, and who changed their role
- Organizations can now choose whether or not their professors can create/clone courses/semesters
- Various small styling fixes and improvements

***

## Version 1.4.5 - Message TA/Student While In Queue

*April 12th, 2025*

#### New Features

- ***General***
  - Faculty can now message students who have questions in their queue (or vise versa)
    - Previously, you were limited to only being able to message each other if the question was actively being helped
- ***Faculty-only***
  - Faculty can now delete questions that are in the "Not Ready" state in queues

#### Improvements

- Added/improved some tooltips around creating anytime questions
- Fixed an issue where profile pictures in the Staff List on the queue page always appeared gray
- Fixed an issue where LMS synchronize documents was not working
  - This bug was first introduced on March 30th. Any documents that weren't synchronized as a result of this bug should now be synchronized properly

***

## Version 1.4.4

*April 5th, 2025*

#### Improvements

- Fixed an issue where newly updated chatbot documents were rarely being used by the chatbot
  - **Important**: If you have uploaded any chatbot documents in the past week, you will need to re-upload them. Alternatively, you can change the "Similarity Threshold Documents" under Chatbot Settings to 0.0. Apologies in advance.
    - Documents uploaded before this time remain unaffected.  

***

## Version 1.4.3 - Preview Chatbot Documents

*Mar 30th, 2025*

#### New Features

- ***Faculty-only***
  - Overhauled chatbot document source links
    - Previously you would need to provide an external "Source URL" that students can click on to see a preview of the document (e.g. a link to the document on canvas)
    - Now, when you upload a document to the chatbot, the document is now stored in the system and will automatically generate a source link
    - When you now click on a link to the document, it will now show in your browser's built-in pdf viewer
    - **The links to these documents are protected** (outside people cannot access them without being in your HelpMe course)

#### Improvements

- You can now upload .xlsx, .md, as well as images to the chatbot
- When clicking on a citation from the chatbot with a page number, it will now take you to said page (if the browser's pdf viewer supports it) 
- Fixed how uploaded slide decks were not given page numbers
- Improved more tooltips around the chatbot
- Various security improvements and bug fixes

***

## Version 1.4.2

*Mar 9th, 2025*

#### Improvements
- Fixed the Chatbot Thoughts tooltip so that it can handle larger thoughts better
- Improved the styling on the chatbot settings page
- Added tooltips to the different chatbot models for easier comparison

***

## Version 1.4.1 - New Local Models

*Mar 4th, 2025*

#### New Features

- ***Faculty-only***
  - Added new AI models
    - Deepseek R1 - A "thinking" model with much smarter answers with reasonable performance, hosted on UBC servers
      - You can see the "thoughts" of its answers by hovering the brain icon on the chatbot picture next to its answer (if its not there, then the course is not using this model)
    - Qwen - A new non-"thinking" model with somewhat smarter answers and good performance, hosted on UBC servers
      - This will be replacing the old llama3 and gemma2 models

#### Improvements

- Fixed an issue where staff would always show up as "busy"

***

## Version 1.4.0 - Anytime Question Comments, Better Calendar Events, Queue Chats While Helping, TA Notes, Overhauled Chatbot Questions Page

*Mar 2nd, 2025*

#### New Features

- ***General***
  - You can now leave comments on Anytime questions!
    - Note that since questions are made hidden from other students initially, only faculty can leave comments on questions until a faculty member marks the question as public
    - All students are given a different "anonymous animal" for each question to protect their privacy from other students (but faculty have the option to see who posted it)
      - A total of 70 anonymous animals with 70 different colours that get randomly picked from
    - Comes with email notifications
  - Added a new "Event Details" popup when hovering calendar events
  - Added the ability for staff to message the students that they are currently helping (or vise-versa)
- ***Faculty-only***
  - Added the ability for TAs to write notes on themselves (or professors can too)
    - These notes are displayed whenever a user hovers over the staff card on the queue page
    - Can also modify these notes on the course roster page
    - This helps the use case if one wanted to display what concepts or courses a TA can help with (e.g. this TA can only help with MATH 101)
  - Faculty can now add/remove/edit source documents on chatbot questions
  - Overhauled the Chatbot Questions page
    - Now shows interactions (so one can follow the full conversation a student has)
    - Now shows when the question was last asked (sorted descending by default to show the newest questions first)
    - Shows the number of times a question was asked (useful for suggested questions)
    - Shows the user's score on the question (when a student thumbs up/ thumbs down a question)
    - For chatbot questions with multiple interactions containing said chatbot question, those are now grouped (useful if one wanted to see what sorts of questions students are asking after selecting a suggested question)

#### Improvements

- Staff are now shown if they are helping a student in another queue or another course (would previously show the staff member as "available")
  - This should help those that are hosting help sessions in different courses at the same time
- Calendar events now show more details on them
- TAs may now subscribe/unsubscribe for email notifications for when new Anytime questions are marked as "Needs faculty help"
  - They are also now default subscribed to said notifications
- Newlines (i.e. pressing "enter") inside Anytime questions now get rendered as a newline rather than a space
- Various small improvements and fixes to the email templates for email notifications
- When navigating to another page on mobile, the navigation drawer will now automatically close
- Added a "back" button to the profile page
- Fixed an issue where your chatbot conversation would reset upon changing pages
- Fixed an issue where students could not edit their Anytime questions after they click "Satisfied" or "Needs faculty help" options
- Fixed an issue where professors that lack the corresponding "organization professor" role would not be able to access the course settings
- Fixed an issue where your Anytime question would start as non-expanded after receiving a new answer (resulting in a scenario where you would need to always click to expand your new question after creating it to see the answer)
- Fixed an issue in some cases where users did not start as subscribed to email notifications by default
  - ***NOTE***: **If you have unsubscribed from any email notifications, you will need to re-unsubscribe**
- Tweaked what is considered an "update" for the Anytime Question Hub (for showing how many updates there are on the Course Home Page)
- Added/changed various tooltips and reworked some UI around the chatbot pages to hopefully be more user-friendly
- Fixed an issue you would not be notified if there was an error during chatbot course document upload
- Fixed an issue where certain documents with null bytes were unable to be processed during chatbot course document upload
- Cleaned up the Mobile UI on the course roster page 
- Various performance and security improvements

***

## Version 1.3.0 - System Chatbot, LMS Synchronize Documents Into Chatbot

*Feb 05, 2025*

#### New Features

- ***General***
  - Added a new "System" Chatbot toggle, allowing you to ask any questions or feedback regarding the HelpMe system 
  	- By default, it will still be in "Course" mode, which will query uploaded course documents as before
  	- HelpMe developers will frequently be looking at these System Chatbot questions to improve the system and Chatbot
    	- So if you notice that the answer was not accurate, try asking it again in a couple days, it may be better!
- ***Faculty-only***
  - Fixed and completely overhauled the Learning Management System (Canvas) integration
  	- Professors can now link their Canvas courses with HelpMe, allowing:
  		- Professors to synchronize assignments (descriptions) and announcements to the HelpMe course chatbot
  		- Professors to compare and see which students is in your HelpMe course and not your Canvas course (or vise-versa)

#### Improvements

- Adjusted and improved tooltips under Chatbot Settings and Export Data (under Course Settings)


***

## Version 1.2.3 - Unread Count for Anytime Questions

*Feb 02, 2025*

#### New Features

- ***General***
  - On the course page, you can now see if you have any unread Anytime Questions
- ***Faculty-only***
  - Added sorting on the Assignment Report modal
    - can now sort by date, student ID, and name
  - Faculty now have the option to add students to the queue with a demo (only works with queues with an assignment ID)

#### Improvements

- Reworked how question text is truncated on question cards. You now click to expand the question card. This also fixes an issue where sometimes the question text tooltip would not show up and thus the full text could not be read
- Fixed an issue where the "Join Zoom Now" modal would not go away once done helping
- Misc bug fixes and improvements

***

## Version 1.2.2

*Jan 19, 2025*

#### Improvements

- Fixed a bug where end date would appear as "Invalid Date" when creating repeat events
- Fixed this modal being very thin on some browsers
- Fixed bug where verifying your email would not work when manually typing in the code
- Hopefully fixed issue with randomly being logged out
- The insights page now shows all insights by default
- Misc bug fixes and improvements


***

## Version 1.2.1 - Chatbot Question -> Anytime Question Conversion

*Jan 15, 2025*

#### New Features

- ***General***
  - Users using the chatbot now have the option convert their question into an Anytime question
    - This is useful if the chatbot gave an unsatisfactory answer, as a faculty member can then review the Anytime question

#### Improvements

- Faculty can now create Anytime questions 
  - While this isn't really intended, this was enabled so that faculty can better learn the system or if they want to demo the system to students
- Fixed a bug where all Anytime questions would be marked as "Human Verified" even if the faculty member did not modify the answer nor clicked the box to mark it as faculty verified
- Fixed a bug where the "Check In" button on the home course page did not work

***

## Version 1.2.0 - Queue Auto-Cleaning, Start of LMS Integrations

*Jan 11, 2025*

#### New Features

- ***General***
  - When the last TA checks out of a queue, students with questions will now be prompted whether they would like to leave the queue or stay
    - If they don't respond in 10 minutes, the question will automatically be closed
- ***Faculty-only***
  - Faculty can now be assigned to events (on the schedule page)! When you do so, said faculty will be prompted to check-out of the queue when the event ends (they can select if they need 10 more minutes). 
    - It is now ***strongly*** recommended that professors set this up as this will solve the problem of TAs forgetting to check out. 
  - Added LMS integration (currently just supports Canvas)
    - Currently, this just allows you to verify if students in your HelpMe course are the same as the ones in your Canvas course, but will be expanded in the future
    - You can access this on the Course Settings page

#### Improvements

- When you create a recurring event, it will temporarily save what you made the end date and make it so your next events you create are automatically set to this end date (this should speed up creating several recurring events at say the start of the semester)
- Queues now properly get cleaned at midnight
- Fixed the search and pagination of the organization users table
- Various bug fixes

***

## Version 1.1.1 - Added Changelog

*Jan 3, 2025*

#### New Features

- ***General***
  - Added a changelog
    - If there are new changes, it will auto-open if you are a professor

#### Improvements

- Revamped the "You're question was deleted by a TA, would you like to rejoin?" popup modal
- Various small bug fixes

***

## Version 1.1.0 - Queue Locations, Pause Questions, Edit Question Tags, Queue Improvements

*Nov 23, 2024*

#### New Features

- ***General***
  - **Queue locations**: Faculty can now give each queue a location (online, hybrid, or in-person).
    - For hybrid queues, students may choose if their question is online or in-person
    - If the student's question is online, they will get a prompt to join the zoom link (that the faculty member can specify at a queue-level or course-level basis) 
      - This only applies to online and hybrid queues
- ***Faculty-only***
  - Faculty can now "**pause**" questions, allowing faculty to pause who they are currently helping
    - This contrasts "requeueing" a student, which is when a student is not ready and requires the student to "rejoin" the queue once ready
  - Faculty can now **edit question tags**

#### Improvements

- The wait times and help times of questions are now more accurate, especially when the question gets helped more than once in its lifetime
  - Previously, the time displayed on the questions was the question's "lifespan," which meant it would increase even when the question was being drafted or being helped
- Questions that are in the process of "requeueing" now show up in the queue displaying as "Not Ready" rather than not showing up at all
- Misc security fixes and improvements

***

## Version 1.0.0 - Insights Page, Upload Chatbot Documents as Slides

*Oct 2024*

#### New Features

- ***General***
  - Added UI and functionality for minimum question tags
    - Faculty can modify this in a queue's settings
    - Students will then be forced to give their questions the specified minimum number of tags
- ***Faculty-only***
  - Added the **insights** page, allowing faculty to gain some insights to the wait times, help times, what types of questions are being asked, and more
  - Added UI for **task creation/edit/deletion**, making it easier to specify assignments and tasks in queues compared to modifying the queue config JSON
  - Added a toggle to allow faculty to upload documents as slides to the course chatbot. This will convert each slide into an image and generate a description of said image

#### Improvements

- Added some more loading states to various buttons
- Various security and UI fixes

***

## Version 0.9.0

*Sep 2024*

- Initial release

***

## Version 0.8.0

*Change is inevitable, except from a vending machine. - Robert C. Gallagher*
