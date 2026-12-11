"""Owner-run password reset for the isolated unified development preview."""
import getpass, hashlib, os, pathlib, secrets, stat, subprocess, sys, warnings

def secure(path, directory=False):
    s=path.lstat()
    kind=stat.S_ISDIR if directory else stat.S_ISREG
    if not kind(s.st_mode) or s.st_uid!=os.getuid() or s.st_mode&0o077:
        raise SystemExit("Unsafe owner configuration permissions.")

def main():
    if len(sys.argv)!=1 or os.getuid()==0 or not sys.stdin.isatty() or not sys.stderr.isatty():
        raise SystemExit("Run interactively as your normal OptiPlex user, without sudo.")
    os.umask(0o077)
    config=pathlib.Path.home()/".config/sports-picker-unified-dev"
    secure(config,True);secure(config/"owner.env")
    pending=config/"owner-reset.env"
    if pending.exists() or pending.is_symlink():
        raise SystemExit("A staged reset already exists; inspect its status before continuing.")
    with warnings.catch_warnings():
        warnings.simplefilter("error",getpass.GetPassWarning)
        password=getpass.getpass("New owner passphrase (16–128 characters): ")
        confirmation=getpass.getpass("Confirm owner passphrase: ")
    if not 16<=len(password)<=128 or len(password.encode("utf-8"))>512 or any(ord(c)<32 or ord(c)==127 for c in password):
        raise SystemExit("Use 16–128 characters, without control characters.")
    if password!=confirmation:raise SystemExit("Passphrases do not match; no changes made.")
    salt=secrets.token_bytes(16)
    digest=hashlib.scrypt(password.encode("utf-8"),salt=salt,n=32768,r=8,p=1,dklen=32,maxmem=64*1024*1024)
    del password,confirmation
    key=secrets.token_hex(32)
    fd=os.open(pending,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
    identity=os.fstat(fd)
    try:
        with os.fdopen(fd,"w") as f:
            f.write(f"SPORTS_UNIFIED_PASSWORD_SCRYPT={salt.hex()}:{digest.hex()}\nSPORTS_UNIFIED_SESSION_KEY={key}\n")
            f.flush();os.fsync(f.fileno())
        subprocess.run(["bash",str(pathlib.Path(__file__).resolve().with_name("preview.sh")),"--reset"],check=True)
    finally:
        try:
            current=pending.lstat()
            if (current.st_dev,current.st_ino)==(identity.st_dev,identity.st_ino):pending.unlink()
        except FileNotFoundError:pass

if __name__=="__main__":
    try:main()
    except KeyboardInterrupt:raise SystemExit("\nReset interrupted.")
    except subprocess.CalledProcessError:raise SystemExit("Reset did not complete. Check the preview status; do not assume the password changed.")
