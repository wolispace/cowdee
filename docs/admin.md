Objects have obj.admin 0 (or undefined), 1, 2, n

When running any command, the actor's admin must be >= the obj.admin to continue 
else "[$actor] doesnt have permissions to [$cmd]"

When trying to code an object, the $actor's admin must be >= $target's admin

A command called admin will set the target's admin to 1 or whatever value 'admin wolis to 3'

When we set or update an object in cowscript, we ignore setting the obj.admin if the actor's admin is < 1


Examples:
the command called into, has admin = 1. When a standard player tries to run it the are stopped, when they try to edit it they are stopped. 

If they create their own command and try to set their own admin > 0 they are stopped.
