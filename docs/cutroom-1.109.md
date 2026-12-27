# Cutroom in 1.109.0: what changed

Every line is something a person can see or do. Nothing here needed a database change.
Checked by `src/lib/cutroomKit.test.mts` (14 unit tests) and a browser suite of 182 checks at
desktop and iPhone size, run against a stand-in for the cloud, not against production.
Not checked on a real iPhone. Lock-screen controls were checked only as far as the track
and cut names reaching the browser; the hover time and the buffered amount on the seek bar
were looked at, not asserted.

## Buttons, sheets and the things every screen shares

1. One set of buttons everywhere: primary, soft, outline, quiet and danger, same height and shape.
2. A visible keyboard focus ring on every button.
3. Buttons answer a press (a slight squeeze), switched off when the device asks for less motion.
4. Buttons that wait for the server show a spinner and cannot be pressed twice.
5. Every icon-only button has a name: read out by screen readers, shown on hover.
6. Every control is at least 44 px on phones.
7. Filter chips carry a count and say whether they are on.
8. Choices of one (who can open a cut, what a link allows) work with the arrow keys.
9. The app's own sheets replace the browser's confirm and prompt boxes everywhere.
10. Sheets slide up from the bottom on a phone and sit in the middle on a wide screen.
11. Escape, or a tap outside, closes a sheet.
12. Focus goes into a sheet when it opens, stays inside it, and returns to the button that opened it.
13. Menus name each action next to its icon.
14. Lists show grey placeholder rows while they load.
15. A list that fails to load says why and offers "Try again", on home, a cut, a profile and Explore.
16. Empty screens say what goes there and offer the button that puts it there.
17. Copying says "copied" only when it worked; a device that refuses is told so.
18. Messages stay visible above an open sheet.
19. Times read "5 min ago", "yesterday", "3 days ago" and stay current while a screen is open.
20. Singular and plural are right everywhere: "1 track", "1 listen", "1 open".

## The frame

21. Header: Back, Explore (marks the screen you are on), your profile picture, sign out.
22. Sign out asks first.
23. The list leaves exactly as much room as the player is tall.
24. Opening another cut or profile starts that screen clean.

## Your cuts

25. A short description and a primary "New cut" button.
26. Totals: cuts, tracks, listens, not heard yet.
27. The "not heard yet" total is also a filter.
28. "Carry on where you were" shows the last cut you opened, with its cover.
29. "Played lately" starts a recent track with one tap.
30. Search looks in titles and notes, with a clear button; Escape clears it.
31. `/` puts the cursor in the search box.
32. `N` starts a new cut.
33. Filters for All, Private, Unlisted and Public, each with its count.
34. Seven sort orders (new: oldest, newest, least listened).
35. A count line ("2 of 4 cuts") with "Clear filters".
36. List or grid of covers (the duplicate strip of covers is gone).
37. Sort, view and filters are remembered on the device.
38. Covers show the first letters of the title on the cut's colour.
39. Each row shows who can open the cut.
40. Pin, with its state readable; a device that cannot remember pins says so.
41. A menu on each cut: open, rename, pin, make private, unlisted or public, delete.
42. A new cut asks for its title first, prefilled with a free name.
43. Rename a cut from the list.
44. Change who can open a cut from the list, with each choice explained.
45. Delete from the list: names the cut and what goes; needs "delete" typed when it has tracks.
46. More: copy the list as text, download it as a spreadsheet, refresh.
47. Workload and cue sheet are two tidy cards whose Copy buttons confirm.
48. "No cuts match" offers "Clear filters".

## One cut

49. Header with cover, title and a summary: "5 tracks, 1 min 56 s, 2.4 MB, 7 listens".
50. Total playing time and total size of the cut.
51. The title saves only when it changed; Enter saves, Escape puts it back, empty is refused, "Saved" shows.
52. A refresh no longer wipes a title or note that is being typed.
53. Play all.
54. Shuffle.
55. Upload, with a busy state.
56. Share, straight to the share links.
57. More: copy the track list, select tracks, refresh, delete the cut.
58. Details: who can open it, with what each choice means in plain words.
59. Note for listeners with a character count; it saves when you leave it and says who sees it.
60. Eight named cover colours, the chosen one ticked.
61. A folder for new uploads, suggesting the folders the cut already has.
62. Upload progress: "Uploading 2 of 5: name", a percentage and a real progress bar.
63. One file failing no longer stops the rest; failed files are listed with the reason.
64. Files that are not audio are skipped and counted in the message.
65. A second upload cannot start while one runs.
66. The drop target no longer flickers, reacts only to files, and names the cut.
67. Tabs with counts: Tracks, Share links, Listens.
68. Search within the cut.
69. Sort tracks: your order, title, newest, longest, most listened.
70. Folder chips with counts, and one for tracks in no folder.
71. A track's row: number, length, size, version, folder, listens, how many notes, its note.
72. The track that plays is marked; its button pauses and resumes instead of restarting.
73. A menu on each track with every action named.
74. Play next.
75. Copy the title.
76. Rename in a sheet (the title was a text field that opened the keyboard on any tap).
77. A note on a track, saved with the track.
78. Move to a folder by tapping one that exists, or out of its folder.
79. Move up and down buttons on desktop rows.
80. Move to the top or the bottom.
81. Reordering writes only the tracks that moved, shows at once and goes back if saving fails.
82. Moving is off, with the reason, while a search, a folder or a sort hides the real order.
83. Replace the audio from the menu, which says what happens to the old take.
84. Version history: listen to an earlier take before deciding.
85. Restore asks first; earlier versions can be downloaded.
86. Download saves through the device's own save flow, named after the track.
87. Deleting a track asks first and says how many versions go with it.
88. Select several tracks; select all or none.
89. Move several to a folder in one write.
90. Delete several with one confirmation that names them.
91. A visitor on a public cut sees the owner's name (it opens their profile) and note, and no owner controls.
92. A cut that is gone or private says so and offers the way back.

## Share links

93. What the link allows is two clear choices.
94. Name a link when you make it (who it is for).
95. Password field with show and hide.
96. "Make one" writes a password that is easy to read out.
97. Stops working after: 1 hour, 1 day, 1 week, 30 days, never, or a number of hours.
98. A line that says what is about to be made.
99. "Your link is ready": the link in a box, copy it, copy a message, or send it.
100. A password is shown once, with a warning that it will not be shown again.
101. If the device refuses to copy, the link is still shown (this used to look like a failure).
102. Links that work and links that ran out are listed apart.
103. Each link: name, password badge, opens and listens, when made and last used, when it stops working.
104. Per link: copy, send, open, change what it allows, rename, turn off after a confirmation.
105. Remove links that ran out.

## Listens

106. Totals: listens, last day, last week, listeners.
107. The track played most.
108. Grouped by day.
109. Filter by track.
110. Download as a spreadsheet.
111. Refresh.
112. Who listened is named plainly: a member, a guest's name, or someone with a link.
113. A cut nobody has heard offers the way to a share link.
114. A note when only the latest 100 are shown.

## The player

115. The queue travels with the player: Next and Previous work from every screen.
116. Drag the seek bar; the time shows while dragging.
117. The seek bar works from the keyboard (arrows, Home, End, Page Up and Down).
118. The time under the pointer shows on hover.
119. How much has loaded shows on the bar.
120. Back and forward 10 seconds.
121. Previous goes to the start of the track first when more than 3 seconds in.
122. The play button shows a spinner while a track loads.
123. Volume and mute (not on iPhone, where the side buttons set the volume).
124. Speed in steps from 0.5× to 2×; tap the speed to go back to 1×.
125. Repeat: off, the cut, one track.
126. Repeating one track restarts it in place: no new link, no extra listen counted.
127. Shuffle, in an order Previous can walk back through.
128. The queue: order, what plays now, tap to jump, time left.
129. Stop after this track.
130. Loop A to B shows its times and is drawn on the bar.
131. Notes pinned to a moment: add, jump to, delete, copy all; marked on the bar and counted on the row. Kept on the device.
132. Keyboard shortcuts, with a sheet that lists them.
133. The shortcuts rest while you type or a sheet is open.
134. Lock-screen and headset controls, with the track and the cut named.
135. A track picks up where it was left, with "Start over".
136. When a track's link has run out the player gets a new one and carries on from the same spot.
137. A track that will not load says so and offers "Try again".
138. A small player and a full one; small by default on phones; the choice is remembered.
139. Volume, speed, repeat and shuffle are remembered on the device.
140. The player names the cut and "track 1 of 5"; tapping it opens the cut.
141. Closing the player stops the sound and remembers the spot.
142. Speed, repeat and the like are announced to screen readers.
143. The list no longer shows through the player.

## Profiles and Explore

144. Profiles load with placeholder rows, say why when they fail, and say when nobody has that name.
145. Follow answers at once, shows it is working, and goes back if it fails.
146. "Follows you".
147. Followers and following open in a sheet.
148. Copy or send your profile link.
149. A profile's cuts show covers and when they changed; your own show who can open each; they can be sorted.
150. Explore: search titles and people, four sort orders, refresh, "Show more".
151. In Explore a person's name is a button of its own.
152. Explore and profiles say what to do when there is nothing to show.
