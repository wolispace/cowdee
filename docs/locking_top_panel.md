If the user has the edit form open and the form is dirty nothing should remove the form.

If the use presses Close button on the form pre presses Escape, the users should get a Confirm() dialog, which will either do nothing or Save and perform a 'look' thus clearing the form from the #top panel.

If the user reads/examines/lists/colorpicks then they should NOT be interupted with a 'look' forced on them from a context (eg push the cup, sends a 'relook loc' which makes all browsers refresh what they see).

However if the user clicks or types a command, that cancels the flag they are reading and they see the results in #top.

Since user typing a command -> context -> all browsers perform context, we need to distinguish a context from other players within the current browser player so only their own commands can result in #top being updated under the above conditions.

Currently a users player.editing is being set to tru incorrectly so they can never read/examine anything.
